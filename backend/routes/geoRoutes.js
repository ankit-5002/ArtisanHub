import express from "express";
import https from "https";

const router = express.Router();

// Reverse geocode using OpenStreetMap Nominatim (server-side to avoid CORS/UA issues)
router.get("/reverse", async (req, res) => {
  try {
    const { lat, lon } = req.query;
    if (!lat || !lon) {
      return res.status(400).json({ message: "lat and lon are required" });
    }

    const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${encodeURIComponent(String(lat))}&lon=${encodeURIComponent(String(lon))}&addressdetails=1`;

    const uaEmail = process.env.NOMINATIM_EMAIL || "9955581546ankit@gmail.com";

    const data = await new Promise((resolve, reject) => {
      const reqHttps = https.request(url, {
        method: "GET",
        headers: {
          "User-Agent": `ArtisanHub/1.0 (${uaEmail})`,
          "Accept-Language": "en-IN,en;q=0.9",
        },
      }, (resp) => {
        let body = "";
        resp.on("data", (chunk) => (body += chunk));
        resp.on("end", () => {
          if (resp.statusCode && resp.statusCode >= 200 && resp.statusCode < 300) {
            try {
              resolve(JSON.parse(body));
            } catch (e) {
              reject(new Error("Invalid JSON from geocoding service"));
            }
          } else {
            reject(new Error(body || `HTTP ${resp.statusCode}`));
          }
        });
      });
      reqHttps.on("error", reject);
      reqHttps.end();
    });

    return res.json(data);
  } catch (err) {
    console.error("Geo reverse error:", err);
    res.status(500).json({ message: "Reverse geocoding failed", detail: err?.message || String(err) });
  }
});

export default router;


