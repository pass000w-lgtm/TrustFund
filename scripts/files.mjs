import { MemoryBlockstore } from "blockstore-core/memory";
import { importer } from "ipfs-unixfs-importer";
import { exporter } from "ipfs-unixfs-exporter";
import { CID } from "multiformats/cid";

const limit = 10 * 1024 * 1024;
const types = [
  [
    "image/png",
    "png",
    (b) => b.subarray(0, 8).toString("hex") === "89504e470d0a1a0a",
  ],
  ["image/jpeg", "jpg", (b) => b.subarray(0, 3).toString("hex") === "ffd8ff"],
  [
    "image/webp",
    "webp",
    (b) =>
      b.toString("ascii", 0, 4) === "RIFF" &&
      b.toString("ascii", 8, 12) === "WEBP",
  ],
  ["application/pdf", "pdf", (b) => b.toString("ascii", 0, 5) === "%PDF-"],
  ["video/mp4", "mp4", (b) => b.toString("ascii", 4, 8) === "ftyp"],
];
export default {
  name: "offline-unixfs",
  configurePreviewServer(server) {
    const blocks = new MemoryBlockstore(),
      entries = new Map();
    let used = 0;
    server.middlewares.use("/files", async (req, res) => {
      const fail = (code, msg) => {
        res.statusCode = code;
        res.end(msg);
      };
      try {
        if (req.method === "POST" && req.url === "/") {
          if (
            req.headers["x-trustfund"] !== "upload" ||
            req.headers["sec-fetch-site"] === "cross-site"
          )
            return fail(403, "僅接受站內上傳");
          const chunks = [];
          let size = 0;
          for await (const chunk of req) {
            size += chunk.length;
            if (size > limit) return fail(413, "檔案超過 10 MiB");
            chunks.push(chunk);
          }
          const bytes = Buffer.concat(chunks);
          const type = types.find((t) => t[2](bytes));
          if (!type || type[0] !== req.headers["content-type"])
            return fail(415, "檔案格式不符");
          if (used + size > limit * 10) return fail(507, "示範空間已滿");
          used += size;
          for await (const { cid } of importer([{ content: bytes }], blocks, {
            cidVersion: 1,
            rawLeaves: true,
          })) {
            const key = cid.toString();
            if (entries.has(key)) used -= size;
            entries.set(key, type);
            res.setHeader("Content-Type", "application/json");
            res.end(JSON.stringify({ cid: key }));
            return;
          }
        }
        const key = req.url.slice(1);
        if (req.method !== "GET" || !entries.has(key))
          return fail(404, "本機沒有此檔案");
        const [mime, ext] = entries.get(key);
        const file = await exporter(CID.parse(key), blocks);
        const chunks = [];
        for await (const chunk of file.content()) chunks.push(chunk);
        res.setHeader("Content-Type", mime);
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
        if (!mime.startsWith("image/"))
          res.setHeader(
            "Content-Disposition",
            'attachment; filename="' + key + "." + ext + '"',
          );
        res.end(Buffer.concat(chunks));
      } catch {
        fail(400, "無法處理檔案");
      }
    });
  },
};
