import { Injectable } from "@nestjs/common";

import { PrismaService, type PrismaTx } from "../../infrastructure/prisma/index.js";
import {
  CATALOG,
  type CatalogEntry,
  type Channel,
  catalogEntry,
  lockReason,
} from "./notification-catalog.js";

export interface ResolvedTemplate {
  readonly entry: CatalogEntry;
  readonly channel: Channel;
  readonly subject: string | null;
  readonly body: string;
  /** Whether the workflow sends on this channel now (never true while locked). */
  readonly active: boolean;
  readonly locked: string | null;
  readonly dltTemplateId: string | null;
  /** Staff have edited the default (a row exists). */
  readonly customised: boolean;
  /** 0 for the untouched default. */
  readonly version: number;
  readonly updatedAt: Date | null;
  readonly updatedById: string | null;
}

/** Templates as the code defines them, with any staff edit applied. */
@Injectable()
export class TemplateStore {
  private readonly prisma: PrismaService;

  constructor(prisma: PrismaService) {
    this.prisma = prisma;
  }

  async resolve(key: string, channel: Channel, tx?: PrismaTx): Promise<ResolvedTemplate | null> {
    const entry = catalogEntry(key);
    const defaults = entry?.channels[channel];
    if (!entry || !defaults) return null;
    const row = await (tx ?? this.prisma.client).notificationTemplate.findUnique({
      where: { key_channel: { key, channel } },
    });
    return this.merge(entry, channel, row);
  }

  async all(): Promise<ResolvedTemplate[]> {
    const rows = await this.prisma.client.notificationTemplate.findMany();
    const byKey = new Map(rows.map((row) => [`${row.key}:${row.channel}`, row]));
    return CATALOG.flatMap((entry) =>
      (Object.keys(entry.channels) as Channel[]).map((channel) =>
        this.merge(entry, channel, byKey.get(`${entry.key}:${channel}`) ?? null),
      ),
    );
  }

  private merge(
    entry: CatalogEntry,
    channel: Channel,
    row: {
      subject: string | null;
      body: string;
      active: boolean;
      dltTemplateId: string | null;
      version: number;
      updatedAt: Date;
      updatedById: string;
    } | null,
  ): ResolvedTemplate {
    const defaults = entry.channels[channel];
    if (!defaults) throw new Error(`${entry.key} has no ${channel} template`);
    const locked = lockReason(entry, channel);
    return {
      entry,
      channel,
      subject: row ? row.subject : (defaults.subject ?? null),
      body: row ? row.body : defaults.body,
      active: !locked && (row ? row.active : defaults.defaultActive),
      locked,
      dltTemplateId: row?.dltTemplateId ?? null,
      customised: row !== null,
      version: row?.version ?? 0,
      updatedAt: row?.updatedAt ?? null,
      updatedById: row?.updatedById ?? null,
    };
  }
}
