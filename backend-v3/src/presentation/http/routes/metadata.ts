import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { Hex } from "../../../domain/types.js";
import type { Dto } from "../dto.js";
import { addressParam, type HttpDeps } from "../server.js";

const putBody = z.object({
  name: z.string(),
  description: z.string().default(""),
  issuedAt: z.string(),
  signature: z.string().regex(/^0x[0-9a-fA-F]+$/),
  links: z.object({ website: z.string(), x: z.string(), discord: z.string() }).partial().strict().optional(),
  cover: z.string().optional(),
});

const historyQuery = z.object({ limit: z.coerce.number().int().min(1).max(200).default(100) });

/** Room for the whole image and nothing more. The exact limit is checked by the use case. */
const COVER_BODY_SLACK = 1024;

export function registerMetadataRoutes(app: FastifyInstance, deps: HttpDeps, dto: Dto): void {
  app.get<{ Params: { address: string } }>(
    "/api/v3/campaigns/:address/metadata",
    async (req, reply) => {
      const address = addressParam(req.params.address, reply);
      if (!address) return;
      const meta = await deps.getMetadata.execute(address);
      // The time lets a client with a wrong clock stamp its signature correctly.
      return { metadata: dto.metadata(meta), serverTime: new Date().toISOString() };
    }
  );

  /** What the creator has changed, and when. Every version carries the signature that proves it. */
  app.get<{ Params: { address: string }; Querystring: Record<string, string> }>(
    "/api/v3/campaigns/:address/metadata/history",
    async (req, reply) => {
      const address = addressParam(req.params.address, reply);
      if (!address) return;
      const { limit } = historyQuery.parse(req.query);
      const { changes, complete } = await deps.getDetailsHistory.execute(address, limit);
      return { history: changes.map(dto.detailsChange), complete };
    }
  );

  /**
   * Creator-signed name, description and links.
   * - application/json: the fields, with `cover` naming the image by its hash;
   * - multipart/form-data: the same fields and the image itself, for clients that predate the
   *   `cover` field. Remove once no deployed frontend uses it.
   */
  app.put<{ Params: { address: string } }>(
    "/api/v3/campaigns/:address/metadata",
    async (req, reply) => {
      const address = addressParam(req.params.address, reply);
      if (!address) return;

      let fields: z.infer<typeof putBody>;
      let inlineCover: Buffer | undefined;

      if (req.isMultipart()) {
        const raw: Record<string, string> = {};
        for await (const part of req.parts()) {
          if (part.type === "file") {
            const bytes = await part.toBuffer(); // read it even when unused, or the request stalls
            if (part.fieldname === "cover") inlineCover = bytes;
          } else if (part.fieldname !== "cover") {
            raw[part.fieldname] = String(part.value);
          }
        }
        fields = putBody.parse(raw);
      } else {
        fields = putBody.parse(req.body);
      }

      const meta = await deps.putMetadata.execute({
        campaign: address,
        name: fields.name,
        description: fields.description,
        issuedAt: fields.issuedAt,
        signature: fields.signature.toLowerCase() as Hex,
        ...(fields.links ? { links: fields.links } : {}),
        ...(fields.cover !== undefined ? { cover: fields.cover } : {}),
        ...(inlineCover ? { inlineCover } : {}),
      });
      return reply.send({ metadata: dto.metadata(meta) });
    }
  );

  // In its own scope, so that raw image bodies are accepted by this one route and nowhere else.
  void app.register(async (scope) => {
    scope.addContentTypeParser(/^image\//, { parseAs: "buffer" }, (_req, body, done) => done(null, body));

    /** The image itself, as the raw request body. It must match the hash the creator signed. */
    scope.put<{ Params: { address: string } }>(
      "/api/v3/campaigns/:address/cover",
      { bodyLimit: deps.maxCoverBytes + COVER_BODY_SLACK },
      async (req, reply) => {
        const address = addressParam(req.params.address, reply);
        if (!address) return;
        const bytes = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
        const meta = await deps.putCover.execute(address, bytes);
        return reply.send({ metadata: dto.metadata(meta) });
      }
    );
  });
}
