module.exports = (request, response) => {
  const country = request.headers["x-vercel-ip-country"];
  const eligible = typeof country === "string" && country.toUpperCase() === "HK";

  response.setHeader("Cache-Control", "private, no-store");
  response.setHeader("Vary", "Origin");
  if (request.headers.origin === "https://azhar-habeeb-mohamed-s.github.io") {
    response.setHeader("Access-Control-Allow-Origin", request.headers.origin);
  }
  response.status(200).json({ eligible });
};
