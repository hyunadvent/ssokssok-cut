-- 원격 설정(난이도·튜닝 값). 한 번 쓴 버전은 고치지 않는다(판 검증이 그 판의 버전 값을 쓴다).
-- 가장 큰 version이 지금 내려주는 값. 되돌리기는 예전 값을 새 버전으로 다시 쓴다. 버전 0은 번들 기본값(행 없음)
CREATE TABLE tuning_versions (
  version INTEGER PRIMARY KEY AUTOINCREMENT,
  -- tuning.json과 같은 모양의 덮어쓰기 일부(JSON)
  overrides TEXT NOT NULL,
  note TEXT,
  admin_email TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
