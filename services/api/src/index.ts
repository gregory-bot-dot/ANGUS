const API_PREFIX = "/api/v1";

export default {
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (
      request.method === "GET" &&
      url.pathname === `${API_PREFIX}/health`
    ) {
      return Response.json({
        status: "success",
        service: "ANGUS API",
        version: "v1",
      });
    }

    return Response.json(
      {
        status: "error",
        code: "NOT_FOUND",
        message: "Route introuvable.",
      },
      { status: 404 }
    );
  },
};