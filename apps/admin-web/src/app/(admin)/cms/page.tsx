import { redirect } from "next/navigation";

/** The CMS has one screen per collection; /cms opens the first. */
export default function CmsIndex() {
  redirect("/cms/pages");
}
