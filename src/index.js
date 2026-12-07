// T/L/L Worker: 화면(public/)과 음악 API(/api/music/*)
// - /        내 턴테이블
// - /deck/   친구용 턴테이블: 같은 index.html(화면이 주소를 보고 친구 모드로 바뀐다). 아이콘·매니페스트는 public/deck/
import { musicApi } from './music.js';
import { json, ensureTables } from './util.js';
import { lyricsApi } from './lyrics.js';
import { spxApi } from './spx.js';
import { tagsApi } from './tags.js';
import { releaseApi } from './release.js';
import { lastfmApi, lbSimilarApi } from './lastfm.js';

export default {
  async fetch(req, env) {
    const url = new URL(req.url), path = url.pathname;
    if (path === '/deck') return Response.redirect(new URL('/deck/', url).toString(), 301);
    if (path === '/deck/' || path === '/deck/index.html') {
      const r = await env.ASSETS.fetch(new Request(new URL('/', url), req));
      return new Response(r.body, r);
    }
    // 예전 Sabathia 주소 모양(/music/…)으로 들어오면 새 주소로
    if (path === '/music' || path.startsWith('/music/')) {
      return Response.redirect(new URL((path.replace(/^\/music\/?/, '/') || '/') + url.search + url.hash, url).toString(), 301);
    }
    if (!path.startsWith('/api/')) return env.ASSETS.fetch(req);
    // 가사(전체화면): DB를 쓰지 않는다
    if (path === '/api/music/lyrics' && req.method === 'GET') return lyricsApi(req);
    // 위클리·데이리스트 이름·곡 목록(임베드 페이지): DB를 쓰지 않는다
    if (path === '/api/music/spx' && req.method === 'GET') return spxApi(req);
    // 디깅: 아티스트 장르 태그(MusicBrainz). DB를 쓰지 않는다
    if (path === '/api/music/tags' && req.method === 'GET') return tagsApi(req);
    // 판 라벨: 실제 바이닐 발매판(카탈로그 번호·레이블·면 나눔·작곡가, MusicBrainz). DB를 쓰지 않는다
    if (path === '/api/music/release' && req.method === 'GET') return releaseApi(req);
    // 디깅: Last.fm(키는 secret LASTFM_KEY) · ListenBrainz 비슷한 아티스트. DB를 쓰지 않는다
    if (path === '/api/music/lf' && req.method === 'GET') return lastfmApi(req, env);
    if (path === '/api/music/lb/similar' && req.method === 'GET') return lbSimilarApi(req);

    // 인증은 Spotify 토큰(X-Spotify)으로 music.js가 한다. 손님 잼 창은 로그인 없이 곡만 보낸다
    try { await ensureTables(env); } catch (err) { return json({ error: err.message || String(err) }, 500); }
    if (path === '/api/music' || path.startsWith('/api/music/')) return musicApi(req, env, path);
    return json({ error: 'Not found' }, 404);
  },
};
