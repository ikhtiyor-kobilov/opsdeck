import { itemRoutes } from "@/lib/knowledge/text-routes";

export const dynamic = "force-dynamic";

export const { GET, PATCH, DELETE } = itemRoutes("documents");
