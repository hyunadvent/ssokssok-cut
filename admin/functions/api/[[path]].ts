/**
 * Pages Function: /api/* → 게임 서버 Worker의 /admin/* (서비스 바인딩 API).
 * 이 Pages 프로젝트 전체를 Cloudflare Access로 막고, Access가 붙여 준 Cf-Access-Jwt-Assertion 헤더를 그대로 넘긴다.
 * Worker도 그 JWT를 다시 검증하므로, 이 함수만 뚫려서는 관리 API를 쓸 수 없다.
 */
interface Env {
  API: Fetcher;
}

export const onRequest: PagesFunction<Env> = async ({ request, env, params }) => {
  const parts = Array.isArray(params.path) ? params.path : [params.path ?? ""];
  const url = new URL(request.url);
  const target = `https://ssokssok-cut-api/admin/${parts.map(encodeURIComponent).join("/")}${url.search}`;
  const headers = new Headers();
  for (const name of ["Cf-Access-Jwt-Assertion", "Content-Type", "X-Admin-Request"]) {
    const v = request.headers.get(name);
    if (v) headers.set(name, v);
  }
  return env.API.fetch(target, {
    method: request.method,
    headers,
    body: request.method === "GET" || request.method === "HEAD" ? undefined : await request.arrayBuffer(),
  });
};
