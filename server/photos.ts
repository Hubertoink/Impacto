import { z } from "zod";
import { allow, Failure } from "./access.ts";

const cdn = z.url({
  protocol: /^https$/,
  hostname: /^(images\.pexels\.com|images\.unsplash\.com|cdn\.pixabay\.com)$/,
});
const photo = z.object({
  urls: z.object({ regular: cdn, thumb: cdn }),
  license_type: z.literal("free"),
  alt_description: z.string().nullish(),
  photographer_full_name: z.string().nullish(),
  source: z.string(),
});

export async function searchPhotos(body: unknown, request = fetch) {
  const key = process.env.PEXAFY_API_KEY?.trim();
  allow(key, "Die Pexafy-Suche ist noch nicht eingerichtet.", 503);
  const { query } = z
    .object({ query: z.string().trim().min(2).max(140) })
    .parse(body);
  const url = new URL("https://api.pexafy.com/api/v1/search/photos");
  url.search = new URLSearchParams({
    q: query,
    per_page: "24",
    orientation: "landscape",
  }).toString();
  try {
    const result = await request(url, {
      headers: { "x-api-key": key },
      redirect: "error",
      signal: AbortSignal.timeout(9000),
    });
    allow(
      result.status !== 429,
      "Das Suchlimit ist erreicht. Bitte später erneut versuchen.",
      429,
    );
    allow(
      result.ok,
      "Pexafy ist nicht verfügbar. Bitte API-Schlüssel und Verbindung prüfen.",
      502,
    );
    const rows = z.array(z.unknown()).parse((await result.json()).data);
    return rows
      .flatMap((row) => {
        const { data } = photo.safeParse(row);
        return data
          ? [
              {
                thumb: data.urls.thumb,
                src: data.urls.regular,
                alt: data.alt_description || query,
                credit: [data.photographer_full_name, data.source]
                  .filter(Boolean)
                  .join(" · ")
                  .slice(0, 200),
              },
            ]
          : [];
      })
      .slice(0, 9);
  } catch (e) {
    if (e instanceof Failure) throw e;
    throw new Failure(
      "Pexafy antwortet nicht. Bitte später erneut versuchen.",
      502,
    );
  }
}
