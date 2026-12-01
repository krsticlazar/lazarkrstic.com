// 301 only the bare *.pages.dev host to the custom domain; preview hosts (*.lazarkrstic-cv.pages.dev) pass through.
export async function onRequest({ request, next }) {
  const u = new URL(request.url);
  if (u.hostname === "lazarkrstic-cv.pages.dev") return Response.redirect("https://lazarkrstic.com" + u.pathname + u.search, 301);
  return next();
}
