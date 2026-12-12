-- 쏙쏙 새치기 서버 저장 구조

-- 사용자. anon_key는 파트너 API 교환으로 받은 익명 식별키(클라이언트가 보낸 값이 아님)
CREATE TABLE users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  anon_key TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  -- 기기 데이터를 서버로 옮긴 시각(첫 접속 1회)
  migrated_at INTEGER,
  banned INTEGER NOT NULL DEFAULT 0,
  ban_reason TEXT,
  memo TEXT,
  -- 이상 징후(타당성 실패, 남의 주문 등) 누계
  flags INTEGER NOT NULL DEFAULT 0,
  -- Profile JSON 전체(src/state/model.ts)
  profile TEXT NOT NULL,
  -- 검색·정렬용 사본
  coins INTEGER NOT NULL DEFAULT 0,
  best_score INTEGER NOT NULL DEFAULT 0,
  best_count INTEGER NOT NULL DEFAULT 0,
  runs INTEGER NOT NULL DEFAULT 0,
  -- 저장할 때마다 1씩 오른다(동시 저장 충돌 감지)
  rev INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_users_created ON users(created_at);
CREATE INDEX idx_users_seen ON users(last_seen_at);

-- 서버 세션(토큰은 SHA-256 해시만 저장)
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX idx_sessions_user ON sessions(user_id);

-- 클라이언트 작업 반영 기록(같은 작업 중복 반영 방지 + 감사)
CREATE TABLE ops (
  user_id INTEGER NOT NULL,
  op_id TEXT NOT NULL,
  type TEXT NOT NULL,
  ok INTEGER NOT NULL,
  reason TEXT,
  coins INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, op_id)
);
CREATE INDEX idx_ops_type_time ON ops(type, created_at);

-- 코인 원장(모든 증감)
CREATE TABLE coin_ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  delta INTEGER NOT NULL,
  reason TEXT NOT NULL,   -- run | buy_character | buy_theme | buy_item | viral | migrate | admin
  ref TEXT,
  balance_after INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_ledger_user ON coin_ledger(user_id, created_at);
CREATE INDEX idx_ledger_reason ON coin_ledger(reason, created_at);

-- 판 기록
CREATE TABLE runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  mode TEXT NOT NULL,
  daily_date TEXT,
  score INTEGER NOT NULL,
  count INTEGER NOT NULL,
  rush_count INTEGER NOT NULL,
  play_time REAL NOT NULL,
  coins INTEGER NOT NULL,
  plausible INTEGER NOT NULL,
  reason TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_runs_user ON runs(user_id, created_at);
CREATE INDEX idx_runs_time ON runs(created_at);

-- 인앱 결제 지급 기록(주문 하나는 한 사용자에게만)
CREATE TABLE iap_orders (
  order_id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  sku TEXT NOT NULL,
  grant_kind TEXT NOT NULL,
  grant_id TEXT,
  status TEXT NOT NULL,          -- 파트너 API 주문 상태(PURCHASED, PAYMENT_COMPLETED, REFUNDED 등)
  purchaser_matched INTEGER,
  granted INTEGER NOT NULL,      -- 실제 지급했는지
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_iap_user ON iap_orders(user_id);
CREATE INDEX idx_iap_time ON iap_orders(created_at);

-- 주문 확인 시도 중 거절된 것(남의 주문, 결제 미완료 등). 이상 지급 확인용
CREATE TABLE iap_rejects (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  order_id TEXT NOT NULL,
  client_sku TEXT,
  reason TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_iap_rejects_time ON iap_rejects(created_at);

-- 토스 포인트 프로모션 지급 기록
CREATE TABLE promotion_grants (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  promotion_code TEXT NOT NULL,
  amount INTEGER NOT NULL,
  result TEXT NOT NULL,          -- granted | already
  reward_key TEXT,
  op_id TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_promo_user ON promotion_grants(user_id, promotion_code);
CREATE INDEX idx_promo_time ON promotion_grants(created_at);

-- 일일 접속(KST 날짜)
CREATE TABLE daily_active (
  date TEXT NOT NULL,
  user_id INTEGER NOT NULL,
  PRIMARY KEY (date, user_id)
);

-- 관리자 작업 기록
CREATE TABLE admin_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  admin_email TEXT NOT NULL,
  action TEXT NOT NULL,
  user_id INTEGER,
  detail TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_audit_time ON admin_audit(created_at);
