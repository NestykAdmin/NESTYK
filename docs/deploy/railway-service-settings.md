# Railway: ค่าที่ต้องตั้งให้ service API ทุก environment

Railway เลิกใช้ config-as-code (`railway.json` / `railway.toml`) แล้ว ไฟล์ `railway.json` ที่ root เก็บไว้เป็นค่าอ้างอิงเท่านั้น
ค่าทั้งหมดต้องตั้งที่ Railway → project `NESTYK` → environment → service → **Settings** ทุกครั้งที่สร้าง environment หรือ service ใหม่

อัปเดต: 1 ธ.ค. 2026

## ค่าที่ต้องเหมือนกันทุก env

| ช่องใน Settings | ค่า |
|---|---|
| Source | `NestykAdmin/NESTYK` · branch ตามตารางด้านล่าง · Root Directory ว่าง |
| Builder | Railpack |
| Build command | `npm run build -w @nestyk/api` |
| Watch paths | `/apps/api/**` `/packages/types/**` `/packages/config/**` `/supabase/migrations/**` `/package.json` `/package-lock.json` |
| **Pre-deploy command** | `node apps/api/scripts/db-push.cjs` (รัน migration ที่ค้างทั้งหมดใน transaction เดียว ถ้าพัง deploy หยุด) |
| Start command | `cd apps/api && NODE_ENV=production node dist/main` |
| Healthcheck path | `/api/v1/health` |
| Restart policy | On failure · max 10 |
| Region | Southeast Asia (Singapore) `asia-southeast1` (ใกล้ Supabase `ap-southeast-1`) |
| Networking | port `8080` |

## ค่าที่ต่างกันต่อ env

| env | Railway environment / service | branch | โดเมน API | Supabase |
|---|---|---|---|---|
| dev | `DEV` / `NESTYK` | `develop` | `nestyk-dev.up.railway.app` | `smlklxkvkfxkkldlqubm` |
| SIT | `sit` / `NESTYK-SIT` | `sit` | `api.sit.nestyk.com` | `yjzqlqvpbdzopzcvntkv` |
| prod | `production` / `NESTYK-PROD` | `main` | `api.nestyk.com` | `htdydxwwroartmnzyjbv` |

Variables ของแต่ละ env ใช้ไฟล์ `.env.api.<env>` (ส่วน A + B ของ template) วางใน Variables → Raw Editor

`DATABASE_URL` ใช้ Session pooler port **5432** และ host ตามที่หน้า Connect ของ project นั้นแสดง (project ใหม่อาจเป็น `aws-1-…` ไม่ใช่ `aws-0-…` ถ้าผิดจะขึ้น `tenant/user … not found`)

## เช็กหลัง deploy

- Deploy Logs ต้องมี `Committed N migration(s).` หรือ `No pending migrations.` ถ้าไม่มี = ยังไม่ได้ตั้ง Pre-deploy command
- `GET /api/v1/health` ต้องได้ `{"status":"ok", … "supabaseConnected":true}`
- ฐานใหม่: ต้อง seed masters ก่อน ไม่อย่างนั้น API หยุดเพราะ `master_roles` ว่าง

## สถานะ (1 ธ.ค. 2026)

- dev, SIT: ตั้งครบตามตารางแล้ว (dev ตั้ง pre-deploy 1 ธ.ค. 17:00 แล้วรัน migration ที่ค้าง 5 ตัวผ่าน, SchemaDrift หายแล้ว)
- prod: ตั้งค่า service แล้ว แต่ยังไม่ผูก repo รอ backup + `db-push --check` กับฐาน prod
