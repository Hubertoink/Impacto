import { z } from "zod";
export const maxBytes = 10 * 1024 * 1024;
export const formats = [
  "pdf",
  "docx",
  "xlsx",
  "pptx",
  "odt",
  "ods",
  "odp",
  "txt",
  "csv",
  "png",
  "jpg",
  "jpeg",
  "webp",
];
export const acceptFiles = formats.map((x) => "." + x).join(",");
export const documentTitle = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .regex(/^[^\x00-\x1f\x7f\\/\u202a-\u202e\u2066-\u2069]+$/);
export const httpsLink = z
  .url({ protocol: /^https$/ })
  .max(2048)
  .refine((v) => {
    try {
      const u = new URL(v);
      return !u.username && !u.password;
    } catch {
      return false;
    }
  }, "Bitte einen gültigen HTTPS-Link ohne Zugangsdaten eingeben.");
export const attachment = z.object({
  type: z.enum(["file", "link", "text"]),
  title: z.string().max(200).optional(),
  url: z.string().max(2048).optional(),
  content: z.string().max(8000).optional(),
});
export const upload = z.object({
  name: documentTitle,
  bytes: z
    .base64()
    .min(1)
    .max(Math.ceil(maxBytes / 3) * 4),
});
export type Attachment = z.infer<typeof attachment>;
export type Upload = z.infer<typeof upload>;
export type ProjectDocument = {
  id: string;
  title: string;
  url: string | null;
  size: number;
  created: string;
};
