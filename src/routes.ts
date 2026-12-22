import { type RouteConfig, index, route } from "@react-router/dev/routes";

export default [
  index("routes/home.tsx"),
  route("admin", "routes/admin.tsx"),
  route("news", "routes/news.tsx"),
  route("auth/callback", "routes/auth-callback.tsx"),
] satisfies RouteConfig;
