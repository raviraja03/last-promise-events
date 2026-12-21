"use client";

import jsQR from "jsqr";
import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";

import { type ScanReply, scanTicket } from "@/app/actions/tickets";
import { Button } from "@/components/ui";
import type { CheckInMethod, CheckInResult } from "@/lib/api/ticket-types";

import styles from "./scanner.module.css";

/**
 * The gate scanner (Phase 8, D26; D10: staff phones, online). Reads QR codes with the phone camera
 * (jsQR on a canvas, nothing leaves the phone but the decoded text) or takes a typed ticket number, and
 * asks apps/api for every verdict: there is no offline mode and nothing is decided or cached here. When
 * the network is down, the gate falls back to the paper process (docs: TICKETING_CHECKIN_API.md).
 */

type CameraState = "off" | "starting" | "on" | "denied" | "unsupported";
type Shown = { reply: ScanReply; code: string; method: CheckInMethod; at: number };

const DECODE_EVERY_MS = 150;
const SAME_CODE_PAUSE_MS = 4000;
const RESULT_PAUSE_MS = 2500;
const MAX_WIDTH = 640;

const TITLES: Record<CheckInResult, string> = {
  ADMITTED: "Admit",
  DUPLICATE: "Already checked in",
  CANCELLED: "Cancelled ticket",
  WRONG_EVENT: "Wrong event",
  NOT_OPEN: "Gate not open yet",
  CLOSED: "Gate closed",
  INVALID: "Not a valid ticket",
};

function toneOf(reply: ScanReply): string {
  if (!reply.ok) return styles.warn ?? "";
  if (reply.outcome.admit) return styles.admit ?? "";
  return reply.outcome.result === "DUPLICATE" ? (styles.warn ?? "") : (styles.refuse ?? "");
}

function buzz(reply: ScanReply) {
  if (typeof navigator === "undefined" || !("vibrate" in navigator)) return;
  navigator.vibrate(reply.ok && reply.outcome.admit ? 80 : [120, 80, 120]);
}

const now = () => Date.now();

export function Scanner({ eventId }: { eventId: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const lastDecode = useRef(0);
  const busy = useRef(false);
  const pausedUntil = useRef(0);
  const lastCode = useRef<{ code: string; at: number } | null>(null);

  const [camera, setCamera] = useState<CameraState>("off");
  const [shown, setShown] = useState<Shown | null>(null);
  const [recent, setRecent] = useState<Shown[]>([]);
  const [manual, setManual] = useState("");
  const [sending, setSending] = useState(false);

  const check = useCallback(
    async (code: string, method: CheckInMethod) => {
      if (busy.current) return;
      busy.current = true;
      setSending(true);
      let reply: ScanReply;
      try {
        reply = await scanTicket(eventId, code, method);
      } catch {
        reply = {
          ok: false,
          message: "No connection to the server. Use the paper fallback if this persists.",
        };
      }
      const entry = { reply, code, method, at: now() };
      pausedUntil.current = entry.at + RESULT_PAUSE_MS;
      setShown(entry);
      setRecent((list) => [entry, ...list].slice(0, 10));
      buzz(reply);
      busy.current = false;
      setSending(false);
    },
    [eventId],
  );

  const stop = useCallback(() => {
    for (const track of stream.current?.getTracks() ?? []) track.stop();
    stream.current = null;
    if (video.current) video.current.srcObject = null;
    setCamera((state) => (state === "on" || state === "starting" ? "off" : state));
  }, []);

  /** One decode attempt on the current camera frame (throttled; paused while a verdict is shown). */
  const decode = useCallback(() => {
    const element = video.current;
    const surface = canvas.current;
    const time = now();
    if (!element || !surface || element.readyState < element.HAVE_ENOUGH_DATA) return;
    if (busy.current || time < pausedUntil.current || time - lastDecode.current < DECODE_EVERY_MS) return;
    lastDecode.current = time;
    const scale = Math.min(1, MAX_WIDTH / element.videoWidth);
    const width = Math.round(element.videoWidth * scale);
    const height = Math.round(element.videoHeight * scale);
    if (!width || !height) return;
    surface.width = width;
    surface.height = height;
    const context = surface.getContext("2d", { willReadFrequently: true });
    if (!context) return;
    context.drawImage(element, 0, 0, width, height);
    const found = jsQR(context.getImageData(0, 0, width, height).data, width, height, {
      inversionAttempts: "dontInvert",
    });
    const code = found?.data.trim();
    if (!code || code.length > 200) return;
    // The same code held in front of the camera is checked once, not every frame.
    if (lastCode.current?.code === code && time - lastCode.current.at < SAME_CODE_PAUSE_MS) return;
    lastCode.current = { code, at: time };
    void check(code, "SCAN");
  }, [check]);

  const start = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setCamera("unsupported");
      return;
    }
    setCamera("starting");
    try {
      const media = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });
      stream.current = media;
      if (video.current) {
        video.current.srcObject = media;
        await video.current.play();
      }
      setCamera("on");
    } catch {
      stop();
      setCamera("denied");
    }
  }, [stop]);

  // The frame loop runs only while the camera is on.
  useEffect(() => {
    if (camera !== "on") return;
    let frame = 0;
    const loop = () => {
      frame = requestAnimationFrame(loop);
      decode();
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [camera, decode]);

  useEffect(() => stop, [stop]);

  async function submitManual(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = manual.trim();
    if (!value) return;
    await check(value, "MANUAL");
    setManual("");
  }

  return (
    <div className={styles.scanner}>
      <div className={styles.viewport}>
        {/* The camera preview: muted and inline so phones play it without going full screen. */}
        <video ref={video} className={styles.video} muted playsInline aria-label="Camera preview" />
        <canvas ref={canvas} className={styles.hidden} aria-hidden="true" />
        {camera !== "on" ? (
          <div className={styles.overlay}>
            {camera === "denied" ? (
              <p>
                The camera is blocked. Allow camera access for this site in the browser settings, or type
                ticket numbers below.
              </p>
            ) : camera === "unsupported" ? (
              <p>This browser cannot use the camera here (it needs HTTPS). Type ticket numbers below.</p>
            ) : null}
            <Button type="button" onClick={() => void start()} disabled={camera === "starting"}>
              {camera === "starting" ? "Starting camera…" : "Start camera"}
            </Button>
          </div>
        ) : null}
      </div>
      {camera === "on" ? (
        <Button type="button" variant="ghost" onClick={stop}>
          Stop camera
        </Button>
      ) : null}

      <div
        className={`${styles.result} ${shown ? toneOf(shown.reply) : styles.idle}`}
        role="status"
        aria-live="assertive"
      >
        {shown ? (
          shown.reply.ok ? (
            <>
              <strong className={styles.verdict}>{TITLES[shown.reply.outcome.result]}</strong>
              <span>{shown.reply.outcome.message}</span>
              {shown.reply.outcome.ticket ? (
                <span className={styles.ticket}>
                  {shown.reply.outcome.ticket.holderName} · {shown.reply.outcome.ticket.ticketTypeName} ·{" "}
                  <span className={styles.mono}>{shown.reply.outcome.ticket.number}</span>
                  {shown.reply.outcome.result === "DUPLICATE" && shown.reply.outcome.ticket.checkedInAt ? (
                    <>
                      <br />
                      Checked in{" "}
                      {new Date(shown.reply.outcome.ticket.checkedInAt).toLocaleTimeString("en-IN")}
                      {shown.reply.outcome.ticket.checkedInByName
                        ? ` by ${shown.reply.outcome.ticket.checkedInByName}`
                        : ""}
                    </>
                  ) : null}
                </span>
              ) : null}
            </>
          ) : (
            <>
              <strong className={styles.verdict}>Not checked</strong>
              <span>{shown.reply.message}</span>
            </>
          )
        ) : (
          <span>{sending ? "Checking…" : "Point the camera at a ticket's QR code."}</span>
        )}
      </div>

      <form className={styles.manual} onSubmit={(event) => void submitManual(event)}>
        <label>
          Ticket number
          <input
            name="code"
            value={manual}
            onChange={(event) => setManual(event.target.value)}
            placeholder="LPB-XXXXXXXX-01"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={40}
          />
        </label>
        <Button type="submit" variant="secondary" disabled={sending || !manual.trim()}>
          Check in
        </Button>
      </form>

      {recent.length > 0 ? (
        <section aria-label="Recent scans">
          <h3 className={styles.heading}>This device, latest first</h3>
          <ul className={styles.history}>
            {recent.map((entry) => (
              <li key={`${entry.at}-${entry.code}`}>
                <span className={toneOf(entry.reply)}>
                  {entry.reply.ok ? TITLES[entry.reply.outcome.result] : "Not checked"}
                </span>{" "}
                {entry.reply.ok && entry.reply.outcome.ticket ? (
                  <span className={styles.mono}>{entry.reply.outcome.ticket.number}</span>
                ) : entry.method === "MANUAL" ? (
                  <span className={styles.mono}>{entry.code.toUpperCase()}</span>
                ) : null}{" "}
                <span className={styles.time}>{new Date(entry.at).toLocaleTimeString("en-IN")}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
