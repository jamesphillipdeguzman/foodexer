/**
 * Vercel Serverless Function: Exercise GIF/image proxy.
 * Uses FOODEXER_API_KEY server-side and validates exercise IDs (no open proxy).
 */

async function fetchBinaryImage(url) {
  const res = await fetch(url, {
    redirect: "follow",
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) {
    return null;
  }
  const contentType = res.headers.get("content-type") || "";
  if (!contentType.startsWith("image/")) {
    return null;
  }
  const buffer = Buffer.from(await res.arrayBuffer());
  if (buffer.length === 0) {
    return null;
  }
  return { contentType, buffer };
}

export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed." });
  }

  const apiKey = process.env.FOODEXER_API_KEY;
  if (!apiKey) {
    return res.status(503).json({
      error: "Exercise image service is not configured on the server.",
    });
  }

  const rawId = typeof req.query.id === "string" ? req.query.id.trim() : "";
  if (!/^[A-Za-z0-9_-]{1,20}$/.test(rawId)) {
    return res.status(400).json({ error: "Invalid or missing exercise ID." });
  }

  const headers = {
    "x-rapidapi-key": apiKey,
    "x-rapidapi-host": "exercisedb.p.rapidapi.com",
  };

  try {
    // 1. Try ExerciseDB /image?resolution=180&exerciseId=... if supported by plan
    const directRes = await fetch(
      `https://exercisedb.p.rapidapi.com/image?resolution=180&exerciseId=${encodeURIComponent(rawId)}`,
      { headers, signal: AbortSignal.timeout(8000) }
    );

    if (directRes.status === 429) {
      return res.status(429).json({ error: "Exercise image rate limit reached." });
    }

    const directType = directRes.headers.get("content-type") || "";
    if (directRes.ok && directType.startsWith("image/")) {
      const buffer = Buffer.from(await directRes.arrayBuffer());
      res.setHeader("Content-Type", directType);
      res.setHeader(
        "Cache-Control",
        "public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400"
      );
      return res.status(200).send(buffer);
    }

    // 2. Fallback to ExerciseDB v1 /exercises/exercise/{id} -> fresh gifUrl
    const metaRes = await fetch(
      `https://exercisedb.p.rapidapi.com/exercises/exercise/${encodeURIComponent(rawId)}`,
      { headers, signal: AbortSignal.timeout(8000) }
    );

    if (metaRes.status === 429) {
      return res.status(429).json({ error: "Exercise image rate limit reached." });
    }
    if (!metaRes.ok) {
      return res.status(502).json({ error: "Failed to resolve exercise image." });
    }

    const meta = await metaRes.json();
    const gifUrl =
      typeof (meta?.gifUrl ?? meta?.image) === "string"
        ? (meta.gifUrl ?? meta.image).trim()
        : "";

    if (!gifUrl || !gifUrl.startsWith("https://")) {
      return res.status(404).json({ error: "Exercise image not available." });
    }

    const img = await fetchBinaryImage(gifUrl);
    if (!img) {
      return res.status(502).json({ error: "Upstream returned invalid image." });
    }

    res.setHeader("Content-Type", img.contentType);
    res.setHeader(
      "Cache-Control",
      "public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400"
    );
    return res.status(200).send(img.buffer);
  } catch (err) {
    if (err?.name === "TimeoutError" || err?.name === "AbortError") {
      return res.status(504).json({ error: "Exercise image request timed out." });
    }
    return res.status(502).json({ error: "Failed to fetch exercise image." });
  }
}
