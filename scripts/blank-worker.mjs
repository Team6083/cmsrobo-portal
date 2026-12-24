export default {
  fetch() {
    return new Response("<!doctype html><html><body></body></html>", {
      headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
    });
  },
};
