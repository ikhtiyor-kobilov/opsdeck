import { collectionRoutes } from "@/lib/knowledge/text-routes";

export const dynamic = "force-dynamic";

export const { GET, POST } = collectionRoutes("documents");
