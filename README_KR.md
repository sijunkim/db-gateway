# DB Gateway MCP Server

[English](README.md) | 한국어

AI 에이전트가 데이터베이스와 직접 상호작용할 수 있도록 하는 MCP(Model Context Protocol) 서버입니다.
8종의 데이터베이스에 대한 145개 이상의 도구를 제공합니다.

## 지원 데이터베이스

| 데이터베이스 | 유형 | 도구 수 | 주요 기능 |
| :--- | :--- | ---: | :--- |
| MySQL | RDBMS | 16 | 쿼리 실행, 스키마 조회, 프로세스 관리 |
| PostgreSQL | RDBMS | 16 | 쿼리 실행, 스키마 조회, 실행 계획 분석 |
| Redshift | Data Warehouse | 27 | 쿼리 실행, S3 COPY/UNLOAD, WLM 관리 |
| MongoDB | Document DB | 14 | CRUD, Aggregation, 인덱스 관리 |
| Redis | In-Memory Store | 21 | String/Hash/List/Set/Sorted Set 전체 지원 |
| DynamoDB | AWS NoSQL | 13 | CRUD, Batch, 트랜잭션 |
| Elasticsearch | Search Engine | 19 | Query DSL 검색, 집계, 인덱스 관리 |
| Kafka | Event Streaming | 19 | 토픽/컨슈머 그룹 관리, 메시지 검색 |

## 활용 예시

DB Gateway의 핵심은 **AI 에이전트가 데이터베이스 스키마를 직접 파악하고, 정확한 쿼리를 생성·실행**할 수 있다는 점입니다.

```
사용자: "지난달 신규 가입자 중 주문을 한 번도 하지 않은 사용자를 찾아줘"

AI 에이전트의 처리 과정:
  1. mysql_get_all_schemas → 전체 테이블 구조 파악
  2. mysql_get_table_relationships → users, orders 테이블 관계 확인
  3. mysql_execute_query → LEFT JOIN + WHERE 조건으로 정확한 쿼리 실행
  4. 결과 해석 및 보고
```

RDBMS(MySQL, PostgreSQL, Redshift)는 DDL 기반으로 스키마를 파악하고, MongoDB는 `mongodb_find_one`으로 샘플 문서를 조회하여 구조를 파악합니다.

## 시작하기

### 요구 사항

- Node.js v18 이상
- npm

### 설치

별도 설치 없이 실행할 수 있습니다:

```bash
npx db-gateway
```

전역 설치도 가능합니다:

```bash
npm install -g db-gateway
db-gateway
```

### 환경 변수 설정

접속 정보는 **데이터베이스 종류별로 커넥션 스트링 하나**에 담습니다. MCP 클라이언트 설정의 `env`로 주입하거나, 프로젝트 루트에 `.env` 파일을 두면 됩니다.

```env
# 사용할 데이터베이스 (쉼표 구분) — 여기 적은 종류의 도구만 활성화됩니다
DBS="mysql,redis"

# Transport 모드 (stdio | sse, 기본값: stdio)
TRANSPORT=stdio

MYSQL="mysql://root:password@127.0.0.1:3306/myapp?alias=dev&default=true"
REDIS="redis://:@127.0.0.1:6379/0?alias=dev&default=true"
```

**커넥션 스트링 형식**

| 변수 | 형식 |
| :--- | :--- |
| `MYSQL` | `mysql://user:password@host:port/database?alias=name` |
| `POSTGRESQL` | `postgresql://user:password@host:port/database?alias=name&ssl=true` |
| `REDIS` | `redis://:password@host:port/database?alias=name` |
| `MONGODB` | `mongodb://user:password@host:port/database?alias=name` |
| `REDSHIFT` | `redshift://user:password@host:port/database?alias=name&ssl=true` |
| `ELASTICSEARCH` | `elasticsearch://user:password@host:port?alias=name` 또는 인증 없이 `http(s)://host:port?alias=name` |
| `KAFKA` | `kafka://user:password@broker1:port,broker2:port?alias=name&mechanism=plain` |

> [!IMPORTANT]
> `alias`는 **필수**입니다. 도구 호출 시 어느 인스턴스에 붙을지 가리키는 이름이며, 누락하면 해당 데이터베이스 연결이 실패합니다.

**여러 인스턴스 연결** — 세미콜론(`;`)으로 구분하면 dev/qa/prod를 동시에 등록할 수 있습니다. `default=true`인 연결이 alias 미지정 시 기본값이 되며, 지정하지 않으면 첫 번째 연결이 기본값입니다.

```env
MYSQL="mysql://root:password@10.0.1.100:3306/myapp?alias=dev&default=true;mysql://app_user:password@qa-rds.ap-northeast-2.rds.amazonaws.com:3306/myapp?alias=qa"
```

DynamoDB만 커넥션 스트링 대신 개별 변수를 사용합니다:

```env
DYNAMODB_REGION="ap-northeast-2"
DYNAMODB_ACCESS_KEY_ID="your_access_key"
DYNAMODB_SECRET_ACCESS_KEY="your_secret_key"
# 로컬 DynamoDB 사용 시
# DYNAMODB_ENDPOINT="http://localhost:8000"
```

전체 옵션은 [`.env.example`](.env.example)을 참고하세요.

### 읽기 전용 모드

`READ_ONLY=true`를 설정하면 쓰기 도구가 **도구 목록에서 아예 숨겨지고**, `*_execute_query`는 SELECT 계열 구문만 통과시킵니다. 운영 DB를 조회용으로만 열어줄 때 사용합니다.

```env
READ_ONLY=true
```

> [!TIP]
> 개발 DB용 게이트웨이와 운영 DB용 게이트웨이를 **서로 다른 MCP 서버로 등록**하고, 운영 쪽에만 `READ_ONLY=true`를 주면 AI 에이전트가 운영 데이터를 실수로 변경할 수 없습니다.

## Transport 모드

두 가지 Transport 모드를 지원합니다:

| 모드 | 설명 | 사용 환경 |
| :--- | :--- | :--- |
| `stdio` (기본) | stdin/stdout으로 통신 | Claude Desktop, 로컬 MCP 클라이언트 |
| `sse` | HTTP SSE 엔드포인트 제공 | 원격 서버 배포, 팀 공유 |

### stdio 모드

Claude Desktop 등에서 직접 프로세스를 실행하는 방식입니다:

```json
{
  "mcpServers": {
    "db-gateway": {
      "command": "npx",
      "args": ["-y", "db-gateway"],
      "env": {
        "DBS": "mysql,redis",
        "MYSQL": "mysql://root:password@127.0.0.1:3306/myapp?alias=dev&default=true",
        "REDIS": "redis://:@127.0.0.1:6379/0?alias=dev&default=true"
      }
    }
  }
}
```

### SSE 모드

서버를 별도로 실행하고, MCP 클라이언트에서 URL로 연결하는 방식입니다:

```bash
TRANSPORT=sse db-gateway
```

```json
{
  "mcpServers": {
    "db-gateway": {
      "type": "sse",
      "url": "http://localhost:9091/sse"
    }
  }
}
```

## 팀 공유: 원격 서버 배포

EC2 등에 DB Gateway를 배포하고, Nginx Reverse Proxy로 팀원들이 URL만 등록하여 사용할 수 있습니다.

### 아키텍처

```
팀원 A (Claude Code)  ──┐
팀원 B (Claude Code)  ──┼── HTTPS ──→ [Nginx Reverse Proxy] ──→ [DB Gateway :9091]
팀원 C (Cursor)       ──┘             mcp-dbgateway.your-domain.com
                                              │
                                              ├──→ [MySQL]
                                              ├──→ [Redis]
                                              ├──→ [Elasticsearch]
                                              └──→ [Kafka]
```

### Nginx 설정

```nginx
server {
    listen 443 ssl;
    server_name mcp-dbgateway.your-domain.com;

    ssl_certificate     /etc/letsencrypt/live/your-domain.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/your-domain.com/privkey.pem;

    location / {
        proxy_pass http://127.0.0.1:9091;

        # SSE 필수 설정
        proxy_http_version 1.1;
        proxy_set_header Connection '';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;

        # 버퍼링 비활성화 (SSE 실시간 전송)
        proxy_buffering off;
        proxy_cache off;

        # 타임아웃 설정 (SSE 장시간 연결 유지)
        proxy_read_timeout 86400s;
        proxy_send_timeout 86400s;
    }
}

server {
    listen 80;
    server_name mcp-dbgateway.your-domain.com;
    return 301 https://$host$request_uri;
}
```

### 멀티 환경 구성

환경별로 서브 도메인을 분리하여 운영할 수 있습니다:

| 서브 도메인 | 용도 |
| :--- | :--- |
| `mcp-dev-dbgateway.your-domain.com` | 개발 DB |
| `mcp-stg-dbgateway.your-domain.com` | 스테이징 DB |
| `mcp-prd-dbgateway.your-domain.com` | 운영 DB (읽기 전용 권장) |

### 프로세스 관리 (PM2)

```bash
# PM2 설치
npm install -g pm2

# 서버 실행
pm2 start db-gateway --name "db-gateway"

# 상태 확인 / 로그 확인
pm2 status
pm2 logs db-gateway

# 서버 재시작 시 자동 실행
pm2 startup
pm2 save
```

## MCP 클라이언트가 서버를 실행하는 방식

프로세스 모델을 이해해야 하는 이유는, 그것이 **데이터베이스 연결의 수명을 결정하기 때문**입니다.

**stdio 모드에서는 MCP 클라이언트가 프로세스를 소유합니다.** Claude Code가 세션 시작 시 `npx db-gateway`를 띄우고, stdin/stdout으로 통신하다가, 세션이 끝나면 종료시킵니다. 그 결과:

- **연결 수명이 세션에 종속됩니다.** 새 세션마다 커넥션 풀을 처음부터 다시 만들며, 세션 간에 공유되는 것은 없습니다.
- **클라이언트마다 서버 프로세스가 하나씩 뜹니다.** Claude Code 창을 두 개 열면 게이트웨이도 두 개고, DB 입장에서는 커넥션이 두 배입니다.
- **stdout은 프로토콜 전용입니다.** 모든 로그는 stderr로 나갑니다. 기동 시 `console.log`를 stderr로 리다이렉트하는 이유가 이것입니다.

**SSE 모드에서는 사용자가 프로세스를 소유합니다.** 게이트웨이가 세션과 무관하게 떠 있으므로 풀이 유지되고, 모든 클라이언트가 같은 연결을 공유합니다.

### 로그는 어디에 남는가

stdio 모드에서 서버의 stderr는 터미널이 아니라 **클라이언트가 가져갑니다.** Claude Code는 다음 위치에 기록합니다:

```
~/Library/Caches/claude-cli-nodejs/<프로젝트경로>/mcp-logs-<서버명>/*.jsonl
```

이 파일에는 도구 호출 내역과 소요 시간, 그리고 **기동 시점의** 서버 stderr가 남습니다. 다만 호출할 때마다 서버가 찍는 출력(포맷된 SQL, `▶`/`✔` 마커)은 여기 캡처되지 않습니다. 그걸 실시간으로 보려면 SSE 모드로 띄워 stderr를 터미널이나 `pm2 logs`로 받아야 합니다.

## 연결 관리

**엔진마다 관리 방식이 다릅니다.** 드라이버가 이미 처리해 주는 범위가 다르기 때문입니다.

| 방식 | 엔진 | 인스턴스별 상태 | Health Check | 유휴 타임아웃 |
| :--- | :--- | :--- | :---: | :---: |
| **커넥션 풀** | MySQL, PostgreSQL, Redshift | alias별 풀 | ✓ 매 호출 | ✓ |
| **상주 클라이언트** | Redis, Elasticsearch, Kafka | alias별 클라이언트 | 드라이버 자체 | ✓ |
| **단일 연결** | MongoDB, DynamoDB | 클라이언트 1개 (alias는 `default` 고정) | 사용 시점 | ✓ |

> [!NOTE]
> 엔진당 여러 인스턴스(`alias=dev;alias=qa`)는 커넥션 풀·상주 클라이언트 방식에서만 지원됩니다. MongoDB와 DynamoDB는 연결을 하나만 유지합니다.

### 도구를 호출할 때마다 일어나는 일 (커넥션 풀 방식)

```
도구 호출
   ├─ 지금 풀을 만드는 중인가?   → 그 Promise 를 기다림 (풀 중복 생성 없음)
   ├─ 살아있는 풀이 있는가?      → 5초 타임아웃으로 ping
   │     ├─ 정상   → 유휴 타이머 리셋 후 사용
   │     └─ 비정상 → 닫고 새로 생성
   └─ 풀이 없는가?               → 생성 → ping 으로 검증 → 등록
```

핵심은 두 가지입니다:

- **동시 호출이 풀을 중복 생성하지 않습니다.** 최초 호출자가 진행 중인 Promise를 저장해 두고 나머지는 그것을 기다립니다. Health Check도 같은 방식으로 중복 제거되므로, 쿼리 10개가 동시에 들어와도 ping은 10번이 아니라 1번입니다.
- **끊긴 연결은 스스로 복구됩니다.** DB가 재시작됐거나 방화벽이 TCP 세션을 끊었으면 ping이 실패하고, 낡은 풀을 버린 뒤 새 풀을 만듭니다. **같은 도구 호출 안에서** 처리되므로 게이트웨이를 재시작할 필요가 없습니다.

### 유휴 타임아웃

기본 **5분**간 사용이 없으면 풀을 닫고 제거합니다. 다음 호출 때 다시 만듭니다. 에이전트 세션을 열어둔 채 방치해도 DB 커넥션을 계속 점유하지 않게 하려는 장치입니다.

연결별로 `idleTimeout` 쿼리 파라미터(밀리초)로 조정합니다:

```env
MYSQL="mysql://<user>:<password>@<host>:3306/<db>?alias=dev&idleTimeout=900000"
```

### 풀 기본값

| 설정 | 기본값 | 쿼리 파라미터 |
| :--- | :--- | :--- |
| 풀 최대 커넥션 수 | `10` | `connectionLimit` |
| 연결 타임아웃 | `10000` ms | `connectTimeout` |
| 유휴 타임아웃 | `300000` ms (5분) | `idleTimeout` |
| Health Check 타임아웃 | `5000` ms | — |
| 풀 소진 시 대기 한도 | 무제한 | — |

> [!IMPORTANT]
> `connectionLimit`은 **alias별 · 게이트웨이 프로세스별** 값입니다. stdio 모드에서는 클라이언트 세션마다 프로세스가 뜨므로, DB가 실제로 받는 부하는 `connectionLimit × 동시 세션 수`입니다. 이를 감안해 값을 정하거나, SSE 모드로 게이트웨이 하나를 공유하세요.

### 기동 시 동작

`DBS`에 지정된 데이터베이스에 시작 시점에 연결하지만, **일부가 실패해도 서버는 멈추지 않습니다.** 에러를 로그로 남기고 연결된 것만으로 계속 동작합니다. MySQL과 Kafka를 설정한 게이트웨이는 Kafka에 못 붙어도 MySQL 도구를 정상 제공합니다. 실제로 무엇이 올라왔는지는 `*_list_connections`로, SSE 모드라면 `GET /health`로 확인합니다.

## 제공 도구 목록

### MySQL (16 tools)

| 도구명 | 설명 |
| :--- | :--- |
| `mysql_execute_query` | SQL 쿼리 실행 |
| `mysql_show_tables` | 테이블 목록 조회 |
| `mysql_describe_table` | 테이블 구조 조회 |
| `mysql_list_databases` | 데이터베이스 목록 조회 |
| `mysql_use_database` | 데이터베이스 전환 |
| `mysql_get_schema` | 테이블 DDL(CREATE TABLE) 조회 |
| `mysql_get_all_schemas` | 전체 테이블 DDL 일괄 조회 |
| `mysql_get_table_relationships` | FK 기반 테이블 관계 조회 |
| `mysql_show_processlist` | 실행 중인 프로세스 목록 |
| `mysql_explain_query` | 쿼리 실행 계획 분석 |
| `mysql_list_indexes` | 테이블 인덱스 목록 |
| `mysql_table_stats` | 테이블 통계 정보 |
| `mysql_show_status` | 서버 상태 변수 |
| `mysql_show_variables` | 서버 시스템 변수 |
| `mysql_kill_process` | 프로세스 종료 |
| `mysql_list_connections` | 등록된 연결 목록 |

### PostgreSQL (16 tools)

| 도구명 | 설명 |
| :--- | :--- |
| `postgresql_execute_query` | SQL 쿼리 실행 |
| `postgresql_show_tables` | 테이블 목록 조회 (public 스키마) |
| `postgresql_describe_table` | 테이블 구조 조회 |
| `postgresql_list_databases` | 데이터베이스 목록 조회 |
| `postgresql_use_database` | 데이터베이스 전환 (재연결) |
| `postgresql_get_schema` | 테이블 스키마 조회 |
| `postgresql_get_all_schemas` | 전체 테이블 스키마 일괄 조회 |
| `postgresql_get_table_relationships` | FK 기반 테이블 관계 조회 |
| `postgresql_show_processlist` | 활성 세션 목록 |
| `postgresql_explain_query` | 쿼리 실행 계획 분석 (JSON) |
| `postgresql_list_indexes` | 테이블 인덱스 목록 |
| `postgresql_table_stats` | 테이블 통계 정보 |
| `postgresql_show_status` | 데이터베이스 상태 조회 |
| `postgresql_show_variables` | 서버 설정 변수 |
| `postgresql_kill_process` | 백엔드 프로세스 종료 |
| `postgresql_list_connections` | 등록된 연결 목록 |

### Redshift (27 tools)

| 도구명 | 설명 |
| :--- | :--- |
| `redshift_execute_query` | SQL 쿼리 실행 |
| `redshift_show_tables` | 테이블 목록 조회 |
| `redshift_describe_table` | 테이블 구조 조회 |
| `redshift_use_database` | 데이터베이스 전환 |
| `redshift_list_databases` | 데이터베이스 목록 조회 |
| `redshift_get_schema` | 테이블 DDL 조회 |
| `redshift_list_schemas` | 스키마 목록 조회 |
| `redshift_create_schema` | 스키마 생성 |
| `redshift_drop_schema` | 스키마 삭제 |
| `redshift_get_table_dist_style` | 분산 스타일/키 조회 |
| `redshift_get_table_sort_keys` | 정렬 키 조회 |
| `redshift_get_table_encoding` | 컬럼 인코딩/압축 조회 |
| `redshift_get_table_constraints` | PK/FK/UNIQUE 제약조건 조회 |
| `redshift_copy_from_s3` | S3에서 데이터 로드 |
| `redshift_unload_to_s3` | 쿼리 결과를 S3로 언로드 |
| `redshift_vacuum` | VACUUM 실행 |
| `redshift_analyze` | ANALYZE 실행 |
| `redshift_truncate_table` | 테이블 TRUNCATE |
| `redshift_get_running_queries` | 실행 중인 쿼리 조회 |
| `redshift_get_query_history` | 쿼리 히스토리 조회 |
| `redshift_get_query_plan` | 쿼리 실행 계획 조회 |
| `redshift_cancel_query` | 실행 중인 쿼리 취소 |
| `redshift_get_locks` | 테이블 락 조회 |
| `redshift_get_table_stats` | 테이블 통계 조회 |
| `redshift_get_disk_usage` | 디스크 사용량 조회 |
| `redshift_get_cluster_info` | 클러스터 정보 조회 |
| `redshift_get_node_info` | 노드/디스크 정보 조회 |

### Redis (21 tools)

| 도구명 | 설명 |
| :--- | :--- |
| `redis_get` / `redis_set` / `redis_del` | 키 조회/설정/삭제 |
| `redis_incr` / `redis_decr` | 정수 값 증가/감소 |
| `redis_hget` / `redis_hset` / `redis_hgetall` / `redis_hdel` | 해시 필드 조작 |
| `redis_lpush` / `redis_rpush` / `redis_lpop` / `redis_rpop` / `redis_lrange` | 리스트 조작 |
| `redis_sadd` / `redis_srem` / `redis_smembers` / `redis_sismember` | 집합 조작 |
| `redis_zadd` / `redis_zrange` / `redis_zrem` | 정렬된 집합 조작 |
| `redis_keys` / `redis_scan` | 키 검색 (scan 권장) |
| `redis_expire` / `redis_ttl` | TTL 관리 |
| `redis_info` / `redis_dbsize` / `redis_type` | 서버 정보 조회 |

### MongoDB (14 tools)

| 도구명 | 설명 |
| :--- | :--- |
| `mongodb_list_databases` / `mongodb_list_collections` | DB/컬렉션 목록 조회 |
| `mongodb_find_one` / `mongodb_find_many` | 문서 조회 |
| `mongodb_insert_one` / `mongodb_insert_many` | 문서 삽입 |
| `mongodb_update_one` / `mongodb_update_many` | 문서 업데이트 |
| `mongodb_delete_one` / `mongodb_delete_many` | 문서 삭제 |
| `mongodb_aggregate` | 집계 파이프라인 실행 |
| `mongodb_count` / `mongodb_distinct` | 카운트/고유 값 조회 |
| `mongodb_collection_stats` / `mongodb_list_indexes` / `mongodb_create_index` | 통계/인덱스 관리 |

### DynamoDB (13 tools)

| 도구명 | 설명 |
| :--- | :--- |
| `dynamodb_list_tables` / `dynamodb_describe_table` | 테이블 조회 |
| `dynamodb_create_table` / `dynamodb_delete_table` | 테이블 관리 |
| `dynamodb_get_item` / `dynamodb_put_item` | 아이템 조회/생성 |
| `dynamodb_update_item` / `dynamodb_delete_item` | 아이템 수정/삭제 |
| `dynamodb_query` / `dynamodb_scan` | 쿼리/스캔 |
| `dynamodb_batch_get_item` / `dynamodb_batch_write_item` | 배치 작업 |
| `dynamodb_transact_write_items` | 트랜잭션 쓰기 |

### Elasticsearch (19 tools)

| 도구명 | 설명 |
| :--- | :--- |
| `elasticsearch_get_cluster_health` / `elasticsearch_get_cluster_info` | 클러스터 상태 |
| `elasticsearch_list_indices` / `elasticsearch_get_index` | 인덱스 목록/상세 |
| `elasticsearch_get_mapping` / `elasticsearch_get_index_settings` | 매핑/설정 조회 |
| `elasticsearch_create_index` / `elasticsearch_delete_index` / `elasticsearch_refresh_index` | 인덱스 관리 |
| `elasticsearch_search` / `elasticsearch_count` / `elasticsearch_aggregate` | 검색/집계 |
| `elasticsearch_get_document` / `elasticsearch_index_document` / `elasticsearch_update_document` / `elasticsearch_delete_document` | 문서 CRUD |
| `elasticsearch_bulk` | 대량 작업 |
| `elasticsearch_list_aliases` / `elasticsearch_create_alias` / `elasticsearch_delete_alias` | 별칭 관리 |

### Kafka (19 tools)

| 도구명 | 설명 |
| :--- | :--- |
| `kafka_list_topics` / `kafka_describe_topic` | 토픽 조회 |
| `kafka_create_topic` / `kafka_delete_topic` | 토픽 생성/삭제 |
| `kafka_get_topic_offsets` / `kafka_get_topic_config` / `kafka_alter_topic_config` | 토픽 설정 관리 |
| `kafka_add_partitions` | 파티션 추가 |
| `kafka_list_consumer_groups` / `kafka_describe_consumer_group` | 컨슈머 그룹 조회 |
| `kafka_get_consumer_group_offsets` / `kafka_reset_consumer_offsets` | 오프셋 관리 |
| `kafka_delete_consumer_group` | 컨슈머 그룹 삭제 |
| `kafka_get_cluster_info` | 클러스터 정보 |
| `kafka_get_messages` / `kafka_get_latest_messages` | 메시지 읽기 |
| `kafka_search_messages_by_timestamp` / `kafka_search_messages_by_key` / `kafka_search_messages_by_content` | 메시지 검색 |
| `kafka_produce_message` | 메시지 발행 |

## Health Check

SSE 모드에서 사용할 수 있습니다:

```
GET /health
```

```json
{
  "status": "ok",
  "databases": ["mysql", "redis", "elasticsearch"],
  "activeSessions": 2
}
```

## 라이선스

MIT
