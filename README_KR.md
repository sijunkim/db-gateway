# DB Gateway MCP Server

[![npm](https://img.shields.io/npm/v/db-gateway)](https://www.npmjs.com/package/db-gateway)
[![MCP Registry](https://img.shields.io/badge/MCP%20Registry-listed-6E56CF)](https://registry.modelcontextprotocol.io/?search=db-gateway)
[![8 databases](https://img.shields.io/badge/8%20databases-145%2B%20tools-0A7EA4)](docs/TOOLS.md)
[![license](https://img.shields.io/npm/l/db-gateway)](LICENSE)

[English](README.md) | 한국어

AI 에이전트가 데이터베이스에 직접 접근하게 해주는 MCP 서버입니다. 8종 엔진, 145개 이상의 도구를 제공합니다.

핵심은 DDL을 프롬프트에 붙여넣는 대신 **에이전트가 스키마를 직접 읽는다**는 점입니다:

```
"지난달 가입했는데 주문은 한 번도 안 한 사용자 찾아줘"

  1. mysql_get_all_schemas          → 전체 테이블 정의 파악
  2. mysql_get_table_relationships  → users ↔ orders 외래키 발견
  3. mysql_execute_query            → LEFT JOIN 실행
```

## 왜 db-gateway 인가

데이터베이스 MCP 서버는 대개 엔진 하나, 많아야 관계형 몇 종만 다룹니다. 앱은 MySQL, 분석은 Redshift, 캐시는 Redis, 이벤트는 Kafka 라면 설정 방식이 제각각인 서버를 네 개 등록해야 합니다.

이건 서버 하나, 설정 블록 하나입니다:

| | 엔진 | 도구 |
| :--- | :--- | ---: |
| **관계형** | MySQL, PostgreSQL, Redshift | 59 |
| **NoSQL** | MongoDB, Redis, DynamoDB | 48 |
| **검색** | Elasticsearch | 19 |
| **스트리밍** | Kafka | 19 |

`DBS` 에 적은 엔진만 활성화되므로, MySQL 만 쓰면 도구 목록도 MySQL 것만 남습니다.

## 실제로 돌려본 화면

아래는 249행이 들어 있는 개발용 MySQL에 실제로 붙어서 진행한 한 세션입니다. 손대지 않은 출력이며 꾸며낸 데이터가 아닙니다. 에이전트가 호출하는 도구는 `mysql_execute_query` 하나뿐이고, 호스트·포트·비밀번호는 보지 못합니다. 그 값들은 클라이언트 설정에 남아 있고 에이전트는 `alias`만 부릅니다.

![Step 1 — READ: 가장 최근에 추가된 항목 조회](docs/images/step-1-read.png)

![Step 2 — CREATE: 새 항목을 추가하면 MySQL이 insertId를 돌려줌](docs/images/step-2-create.png)

![Step 3 — UPDATE: 그 기본키만 지목해 냉동으로 옮김, 정확히 한 행만 변경](docs/images/step-3-update.png)

![Step 4 — DELETE: 같은 기본키로 해당 행 삭제](docs/images/step-4-delete.png)

![Step 5 — VERIFY: 원래의 249행으로 복귀](docs/images/step-5-verify.png)

같은 서버를 `READ_ONLY=true`로 운영 DB에 붙이면 2~4단계는 **아예 존재하지 않습니다.** 쓰기 도구가 등록조차 되지 않으므로 에이전트는 그 도구를 볼 수도, 부를 수도 없습니다.

## 시작하기

Node.js 18 이상이 필요합니다. 설치 없이 MCP 클라이언트에 등록하면 됩니다:

```json
{
  "mcpServers": {
    "db-gateway": {
      "command": "npx",
      "args": ["-y", "db-gateway"],
      "env": {
        "DBS": "mysql,redis",
        "MYSQL": "mysql://<user>:<password>@<host>:3306/<database>?alias=dev&default=true",
        "REDIS": "redis://:@<host>:6379/0?alias=dev&default=true"
      }
    }
  }
}
```

`DBS`에 적은 엔진만 활성화되고, 해당 도구만 등록됩니다.

### 커넥션 스트링

엔진당 하나씩 지정합니다. 세미콜론으로 여러 인스턴스를 나열합니다.

| 변수 | 형식 |
| :--- | :--- |
| `MYSQL` | `mysql://<user>:<password>@<host>:<port>/<db>?alias=name` |
| `POSTGRESQL` | `postgresql://<user>:<password>@<host>:<port>/<db>?alias=name&ssl=true` |
| `REDIS` | `redis://:<password>@<host>:<port>/<db-index>?alias=name` |
| `MONGODB_URI` | `mongodb://<user>:<password>@<host>:<port>/<db>` — 표준 MongoDB URI, `alias` 없음 |
| `REDSHIFT` | `redshift://<user>:<password>@<host>:<port>/<db>?alias=name&ssl=true` |
| `ELASTICSEARCH` | `elasticsearch://<user>:<password>@<host>:<port>?alias=name` 또는 `http(s)://<host>:<port>?alias=name` |
| `KAFKA` | `kafka://<user>:<password>@<broker>:<port>,<broker2>:<port>?alias=name&mechanism=plain` |

> [!IMPORTANT]
> `alias`는 필수입니다. 도구가 특정 인스턴스를 지목하는 이름이라, 빠뜨리면 해당 엔진 연결이 실패합니다.

**같은 엔진을 여러 개** 쓸 때는 커넥션 스트링을 세미콜론으로 이어 붙입니다. 에이전트는 아무 도구에나 `alias` 인자를 넘겨 하나를 고르고, alias를 지정하지 않았을 때 쓸 연결은 `default=true`로 표시합니다:

```env
MYSQL="mysql://<user>:<password>@<dev-host>:3306/<db>?alias=dev&default=true;mysql://<user>:<password>@<prod-host>:3306/<db>?alias=prod"
```

MongoDB와 DynamoDB는 예외입니다. MongoDB는 `MONGODB_URI` 하나로 단일 연결을 쓰며, URI에 `alias` 옵션을 넣으면 드라이버가 거부합니다. DynamoDB는 `DYNAMODB_REGION`, `DYNAMODB_ACCESS_KEY_ID`, `DYNAMODB_SECRET_ACCESS_KEY`를 사용합니다. 전체 옵션은 [`.env.example`](.env.example)에 있습니다.

## 읽기 전용 모드

`READ_ONLY=true`를 주면 쓰기 도구가 목록에서 아예 사라집니다. 자유 SQL 도구(`*_execute_query`, `*_explain_query`)는 남되 두 겹으로 막습니다.

- 한 번에 `SELECT`·`SHOW`·`DESCRIBE`·`EXPLAIN` 한 문장만 통과합니다. `;`로 이은 여러 문장, `SELECT ... INTO`, `EXPLAIN ANALYZE`, MySQL `/*! */` 주석, 따옴표 문자열 안의 백슬래시는 거부합니다.
- 문장은 읽기 전용 트랜잭션 안에서 실행되므로, 쓰기를 하는 함수를 불러도 실패합니다(MySQL·PostgreSQL에서 확인, Redshift는 미검증).

MongoDB 읽기 도구는 `$out`·`$merge`·`$where`·`$function`·`$accumulator`를 거부합니다. `true`·`1`·`yes`·`on` 모두 이 모드를 켜고, 알아볼 수 없는 값도 경고와 함께 켭니다.

> [!IMPORTANT]
> 이것은 게이트웨이의 방어선이지 DB 권한이 아닙니다. 읽기 권한만 있는 DB 계정과 함께 쓰세요.

운영 DB는 이 플래그를 켠 별도 MCP 서버로 등록하세요. 에이전트 입장에서는 쓰기 도구가 존재하지 않으므로 운영 데이터를 건드릴 수 없습니다.

```json
"db-gateway-prod": {
  "command": "npx",
  "args": ["-y", "db-gateway"],
  "env": { "READ_ONLY": "true", "DBS": "mysql", "MYSQL": "..." }
}
```

## 문서

- **[Tool Reference](docs/TOOLS.md)** — 145개 도구 전체 목록 (엔진별)
- **[Connection Management](docs/CONNECTIONS.md)** — 커넥션 풀·health check, `connectionLimit`이 세션 수만큼 곱해지는 이유
- **[Deployment](docs/DEPLOYMENT.md)** — SSE 모드, Nginx, PM2, 팀 공유 구성

## 라이선스

MIT
