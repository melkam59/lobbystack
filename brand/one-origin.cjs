// OpenLiteSpeed sends the browser's Origin header twice when it passes a request on. Node joins the
// two with a comma, and the login check then refuses them. This keeps one copy, only when every copy
// is exactly the same; different values stay joined and are still refused.
const http = require("node:http");
const emit = http.Server.prototype.emit;
http.Server.prototype.emit = function (event, req, ...rest) {
  if ((event === "request" || event === "upgrade") && req?.headers?.origin) {
    const raw = req.rawHeaders, at = [];
    for (let i = 0; i < raw.length; i += 2) if (raw[i].toLowerCase() === "origin") at.push(i);
    if (at.length > 1 && at.every((i) => raw[i + 1] === raw[at[0] + 1])) {
      req.headers.origin = raw[at[0] + 1];
      for (const i of at.slice(1).reverse()) raw.splice(i, 2);
    }
  }
  return emit.call(this, event, req, ...rest);
};
