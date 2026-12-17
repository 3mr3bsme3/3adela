# 3adela Platform — Final Phase AWS Cloud Architecture (`eu-north-1`)

**Course:** Cloud Computing — AASTMT  
**Project:** 3adela (منصة عديلة) — Real-Time Competitive Programming Battleground + AI Fair-Play  
**AWS Region:** `eu-north-1` (Europe - Stockholm) | **CloudFront WAF Region:** `us-east-1` (Global)  
**Account ID:** `462703782761`

---

## 1. Complete AWS Architecture Diagram

```mermaid
flowchart TD
    User["👤 User / Browser"]

    subgraph EdgeWAF ["🛡️ Public Edge & AWS WAF Web ACLs"]
        WAF_ALB["🛡️ AWS WAF (Regional)<br/>3adela-regional-waf<br/>SQLi + XSS/Common + Rate-Limit"]
        WAF_CF["🛡️ AWS WAF (CloudFront)<br/>3adela-cloudfront-waf<br/>SQLi + XSS/Common + Rate-Limit"]
        CF["🌍 Amazon CloudFront (OAC)<br/>d3mkr86cizqv3h.cloudfront.net"]
        APIGW["🚪 Amazon API Gateway (REST)<br/>3adela-fairplay-api (/prod/predict)"]
    end

    subgraph S3Storage ["🪣 Private Storage (No Direct Public Access)"]
        S3["🪣 Amazon S3 (Private Bucket)<br/>3adela-platform-462703782761<br/>models/model.tar.gz + assets/"]
    end

    subgraph ServerlessML ["🤖 Serverless AI Fair-Play Pipeline"]
        Lambda["⚡ AWS Lambda (Python 3.12)<br/>3adela-fairplay-invoker"]
        SageMaker["🧠 Amazon SageMaker Serverless Endpoint<br/>3adela-fairplay-endpoint<br/>LightGBM (CoDET-M4 • 97.78% Acc)"]
        ECR_SM["📦 Amazon ECR<br/>3adela-sagemaker-fairplay:latest"]
    end

    subgraph VPC ["☁️ Amazon VPC (10.0.0.0/16) — vpc-0e3c56f8ee92268b0"]
        IGW["🌐 Internet Gateway (3adela-igw)"]

        subgraph PublicSubnets ["Public Subnets (10.0.1.0/24 & 10.0.2.0/24)"]
            ALB["⚖️ Application Load Balancer<br/>3adela-alb (:80) | SG: 3adela-alb-sg"]
            EC2["🖥️ Amazon EC2 (t3.micro) + Elastic IP: 16.16.17.26<br/>ECS Cluster: 3adela-cluster | SG: 3adela-ecs-sg"]
            ECS["🐳 Amazon ECS Service: 3adela-app-service<br/>Container: 3adela-web (:5000)<br/>React SPA + Express + Socket.io + SubmissionWatcher"]
            ECR_APP["📦 Amazon ECR<br/>3adela-app:latest"]
        end

        subgraph PrivateSubnets ["Private Subnets (10.0.11.0/24 & 10.0.12.0/24)"]
            RDS["🗄️ Amazon RDS MySQL 8.0 (db.t3.micro)<br/>adela-mysql-db (:3306) | SG: 3adela-rds-sg<br/>No Public Access"]
        end
    end

    %% User Traffic Flows
    User -->|HTTPS Assets| WAF_CF --> CF -->|OAC SigV4 Only| S3
    User -->|HTTP/WS App| WAF_ALB --> IGW --> ALB -->|:5000 from ALB SG only| ECS
    EC2 --- ECS
    ECR_APP -.->|Pull Docker Image| ECS
    ECS -->|:3306 from ECS SG only| RDS
    ECS -->|POST /predict| WAF_ALB --> APIGW --> Lambda -->|InvokeEndpoint| SageMaker
    S3 -.->|model.tar.gz| SageMaker
    ECR_SM -.->|Pull Inference Image| SageMaker
```

---

## 2. Deployed AWS Services Checklist (100% Project Requirements)

| Required AWS Service | Deployed Resource | Details / Endpoint |
|---|---|---|
| **Amazon VPC** | `3adela-vpc` (`vpc-0e3c56f8ee92268b0`) | `10.0.0.0/16`, 2 Public Subnets (`10.0.1.0/24`, `10.0.2.0/24`), 2 Private Subnets (`10.0.11.0/24`, `10.0.12.0/24`), IGW, Route Tables |
| **Security Groups** | `3adela-alb-sg`, `3adela-ecs-sg`, `3adela-rds-sg` | Least-privilege: only ALB `:80/:443` open to internet; ECS `:5000` only from ALB SG; RDS `:3306` only from ECS SG |
| **Amazon EC2 + Elastic IP** | `3adela-ecs-ec2-host` (`i-0b00c16d7b2af484b`) | `t3.micro` (ECS-Optimized AL2023) with fixed Elastic IP **`16.16.17.26`** |
| **Amazon S3 + CloudFront** | `3adela-platform-462703782761` + `EK6VE4P0LW42K` | Strictly private S3 (`BlockPublicAccess=ALL`, direct URL returns `403`); served via CloudFront OAC `https://d3mkr86cizqv3h.cloudfront.net` |
| **Amazon SageMaker** | `3adela-fairplay-endpoint` | Serverless Inference (`2048 MB`, `MaxConcurrency=5`) running trained LightGBM `model.tar.gz` (97.78% Test Acc on CoDET-M4) |
| **AWS Lambda + API Gateway** | `3adela-fairplay-invoker` + `3adela-fairplay-api` | `https://kajxenyx80.execute-api.eu-north-1.amazonaws.com/prod/predict` |
| **Docker + Amazon ECR** | `Dockerfile` + `3adela-app` & `3adela-sagemaker-fairplay` | Multi-stage Node 20 + React Vite container & Python 3.12 SageMaker container |
| **Amazon ECS + ALB** | `3adela-cluster` / `3adela-app-service` + `3adela-alb` | Live URL: `http://3adela-alb-340687138.eu-north-1.elb.amazonaws.com` (Health check `/api/health`) |
| **Amazon RDS (Private)** | `adela-mysql-db` | Private MySQL 8.0 (`db.t3.micro`) inside Private Subnets (`adela_db`) |
| **AWS WAF (All Public Endpoints)** | `3adela-regional-waf` + `3adela-cloudfront-waf` | Attached to **ALB**, **CloudFront (S3)**, AND **API Gateway (Lambda/SageMaker)** — SQLi, Common/XSS, Rate-Limit (500/5m) |

---

## 3. Live WAF Blocking Demo Commands (For Discussion)

All 3 public surfaces actively return **`403 Forbidden`** on SQL Injection / XSS payloads:
1. **ALB (ECS App):** `http://3adela-alb-340687138.eu-north-1.elb.amazonaws.com/api/health?id=1'%20OR%20'1'='1` → **403 Blocked**
2. **CloudFront (Private S3):** `https://d3mkr86cizqv3h.cloudfront.net/assets/logo_3adela.svg?id=1'%20OR%20'1'='1` → **403 Blocked**
3. **API Gateway (Lambda + SageMaker):** `https://kajxenyx80.execute-api.eu-north-1.amazonaws.com/prod/predict?id=1'%20OR%20'1'='1` → **403 Blocked**
4. **Direct S3 Public Access:** `https://3adela-platform-462703782761.s3.eu-north-1.amazonaws.com/assets/logo_3adela.svg` → **403 Blocked (Private Bucket)**
