import test from "node:test";
import assert from "node:assert/strict";
import { searchPhotos } from "../server/photos.ts";

test("Pexafy gibt nur freigegebene Fotoadressen und Bildnachweise zurück", async (t) => {
  const old = process.env.PEXAFY_API_KEY;
  t.after(() => {
    if (old === undefined) delete process.env.PEXAFY_API_KEY;
    else process.env.PEXAFY_API_KEY = old;
  });
  delete process.env.PEXAFY_API_KEY;
  await assert.rejects(searchPhotos({ query: "Test" }), /nicht eingerichtet/);
  process.env.PEXAFY_API_KEY = "test";
  const thumb = "https://images.pexels.com/photos/123/photo.jpeg?w=200",
    regular = "https://images.pexels.com/photos/123/photo.jpeg?w=1280";
  const result = await searchPhotos(
    { query: "Workshop", title: "Vertraulich" },
    async (url, options) => {
      assert.equal(new URL(String(url)).searchParams.get("q"), "Workshop");
      assert.equal(String(url).includes("Vertraulich"), false);
      assert.equal(new Headers(options?.headers).get("x-api-key"), "test");
      const photo = {
        urls: { thumb, regular },
        photographer_full_name: "Fotografin",
        source: "Pexels",
        license_type: "free",
      };
      return Response.json({
        data: [
          photo,
          { ...photo, license_type: "unknown" },
          { ...photo, urls: { thumb, regular: "https://example.org/a.jpg" } },
        ],
      });
    },
  );
  assert.deepEqual(result, [
    { thumb, src: regular, credit: "Fotografin · Pexels", alt: "Workshop" },
  ]);
  await assert.rejects(
    searchPhotos(
      { query: "Test" },
      async () => new Response(null, { status: 429 }),
    ),
    /Suchlimit/,
  );
});
