import type { LoraService } from "../../services/lora-service.ts";
import { requireLangHeader } from "../request.ts";
import type { Router } from "../router.ts";

export function registerLoraRoutes(router: Router, loras: LoraService): void {
  router
    .get("/api/loras", () => loras.list())
    .post("/api/loras/:id/download", (ctx) => {
      requireLangHeader(ctx);
      return loras.download(ctx.params.id!);
    });
}
