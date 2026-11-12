# 3adela Platform — AWS Cloud Architecture Documentation

**Course:** Software Engineering for Cloud Applications  
**Institution:** Arab Academy for Science, Technology and Maritime Transport (AASTMT)  
**Project:** 3adela (منصة عديلة) — Real-Time Competitive Programming Battleground  
**AWS Region:** `eu-north-1` (Europe - Stockholm)  
**Deployment Tool:** AWS CloudFormation (Infrastructure as Code)

---

## 1. High-Level AWS Architecture Diagram

```mermaid
flowchart TD
    subgraph InternetClients ["🌐 External World (Internet)"]
        User["User / Web Browser"]
        CF["Codeforces API"]
    end

    subgraph AWSCloud ["☁️ AWS Cloud (eu-north-1)"]
        S3["🪣 Amazon S3 Bucket\n3adela-assets-837465733617\n(User Avatars & Media)"]

        subgraph VPC ["🛡️ Amazon VPC (10.0.0.0/16) - 3adela-vpc"]
            IGW["🚪 Internet Gateway (3adela-igw)"]
            
            subgraph PublicSubnets ["Public Subnets (Direct Internet Route via IGW)"]
                subgraph PubSub1 ["Public Subnet 1 (10.0.1.0/24) - AZ: eu-north-1a"]
                    subgraph WebSG ["🔒 Web Security Group (3adela-web-sg)"]
                        direction TB
                        EC2["🖥️ Amazon EC2 (t3.micro - Ubuntu 24.04)\n3adela-web-server"]
                        Nginx["Nginx Reverse Proxy (:80)"]
                        Vite["React 18 SPA (Built Static Assets)"]
                        Backend["Node.js / Express Backend (:5000)\nSocket.io WebSocket Server\nLive Submission Watcher"]
                        
                        EC2 --- Nginx
                        Nginx -->|Serves Static UI| Vite
                        Nginx -->|Proxy /api & /socket.io| Backend
                    end
                end
                
                PubSub2 ["Public Subnet 2 (10.0.2.0/24) - AZ: eu-north-1b\n(High Availability Standby)"]
            end

            subgraph PrivateSubnets ["Private Subnets (Isolated - No Direct Internet Access)"]
                subgraph PrivSub1 ["Private Subnet 1 (10.0.11.0/24) - AZ: eu-north-1a"]
                    subgraph DBSG ["🔒 Database Security Group (3adela-rds-sg)"]
                        RDS["🗄️ Amazon RDS MySQL 8.0 (db.t3.micro)\nadela-mysql-db\nDatabase: 3adela_db (:3306)"]
                    end
                end
                
                PrivSub2 ["Private Subnet 2 (10.0.12.0/24) - AZ: eu-north-1b\n(RDS Subnet Group Member)"]
            end
        end
    end

    %% Traffic Connections
    User -->|HTTP :80 / HTTPS :443| IGW
    IGW -->|Route Table 0.0.0.0/0| Nginx
    Backend -->|Inbound 3306 (MySQL Protocol)| RDS
    Backend -->|S3 SDK PutObject / GetObject| S3
    Backend -->|HTTPS Outbound Polling| CF

    %% Styling
    classDef internet fill:#1e293b,stroke:#64748b,stroke-width:2px,color:#fff;
    classDef vpc fill:#0f172a,stroke:#3b82f6,stroke-width:3px,color:#fff;
    classDef publicSub fill:#134e4a,stroke:#14b8a6,stroke-width:2px,color:#fff;
    classDef privateSub fill:#3b0764,stroke:#a855f7,stroke-width:2px,color:#fff;
    classDef awsService fill:#1e1b4b,stroke:#6366f1,stroke-width:2px,color:#fff;
    classDef securityGroup fill:#451a03,stroke:#f59e0b,stroke-width:2px,color:#fff;

    class User,CF internet;
    class VPC vpc;
    class PubSub1,PubSub2 publicSub;
    class PrivSub1,PrivSub2 privateSub;
    class EC2,RDS,S3,IGW awsService;
    class WebSG,DBSG securityGroup;
```

---

## 2. Infrastructure Specification Table

| Component | AWS Resource | Name / Identifier | Subnet / Scope | Configuration Details |
| :--- | :--- | :--- | :--- | :--- |
| **Network** | `AWS::EC2::VPC` | `3adela-vpc` (`vpc-0bde98e084281727e`) | `10.0.0.0/16` | DNS Resolution & Hostnames enabled |
| **Internet Gateway** | `AWS::EC2::InternetGateway` | `3adela-igw` (`igw-03600196fae134c54`) | VPC Attached | Enables public internet access for public subnets |
| **Public Subnet 1** | `AWS::EC2::Subnet` | `3adela-public-subnet-1` (`subnet-078b47bc45a6ad746`) | `10.0.1.0/24` (AZ `eu-north-1a`) | Hosts EC2 Web & App Server |
| **Public Subnet 2** | `AWS::EC2::Subnet` | `3adela-public-subnet-2` (`subnet-0cdf08559e1b173b7`) | `10.0.2.0/24` (AZ `eu-north-1b`) | Multi-AZ redundancy |
| **Private Subnet 1** | `AWS::EC2::Subnet` | `3adela-private-subnet-1` (`subnet-01612079af37494ca`) | `10.0.11.0/24` (AZ `eu-north-1a`) | Dedicated to RDS MySQL (no public IP) |
| **Private Subnet 2** | `AWS::EC2::Subnet` | `3adela-private-subnet-2` (`subnet-06da39626b01e0256`) | `10.0.12.0/24` (AZ `eu-north-1b`) | Required for RDS Multi-AZ subnet groups |
| **Compute (Web/App)**| `AWS::EC2::Instance` | `3adela-web-server` (`i-03a178e842ea1c16b`) | Public Subnet 1 (`10.0.1.114`) | Ubuntu 24.04 LTS (`t3.micro`), 20 GB gp3 EBS |
| **Elastic IP** | `AWS::EC2::EIP` | `3adela-elastic-ip` (`16.16.45.158`) | `eipalloc-097a4c8185f255b68` | Static IPv4 associated with EC2 (`eipassoc-0da45079318c0c1f0`) |
| **Database** | `AWS::RDS::DBInstance` | `adela-mysql-db` | Private Subnets (`adela-db-subnet-group`) | MySQL 8.0.46 (`db.t3.micro`), 20 GB gp2 (`adela-mysql-db.cbu2g0qi0znp.eu-north-1.rds.amazonaws.com`) |
| **Object Storage** | `AWS::S3::Bucket` | `3adela-assets-549024266545` | `eu-north-1` | Stores user profile avatars (`avatars/*`) with Public Read Policy & CORS |
| **Process Manager** | Systemd / PM2 | `3adela-backend` | EC2 OS Layer | High-availability process recovery & zero-downtime |
| **Web Server** | Nginx | Default VirtualHost | EC2 Port 80 | Static assets + reverse proxy for `/api` & WebSockets |

---

## 3. Security Groups Breakdown

### A. Web Tier Security Group (`3adela-web-sg`)
* **Inbound Rules:**
  * **Port 80 (HTTP):** `0.0.0.0/0` — Allows web browsers to access the React frontend and Nginx.
  * **Port 443 (HTTPS):** `0.0.0.0/0` — Ready for SSL/TLS encrypted traffic.
  * **Port 5000 (Backend API):** `0.0.0.0/0` — Direct backend testing access.
  * **Port 22 (SSH):** `0.0.0.0/0` — Secure administrative terminal access via key pair (`3adela-key.pem`).
* **Outbound Rules:**
  * All traffic allowed (`0.0.0.0/0`) for downloading system updates, npm packages, Codeforces API polling, and S3 communication.

### B. Database Tier Security Group (`3adela-rds-sg`)
* **Inbound Rules:**
  * **Port 3306 (MySQL):** Source restricted **ONLY to `3adela-web-sg`**.
  * No public internet access is possible. Direct external connections to the database are strictly rejected.
* **Outbound Rules:**
  * Standard database response traffic.

---

## 4. End-to-End Request Lifecycle

1. **User Navigation:**
   * A user opens `http://<EC2_PUBLIC_IP>` in their browser.
   * Traffic enters through the **Internet Gateway** and is routed to the EC2 instance inside **Public Subnet 1**.
2. **Frontend Delivery:**
   * Nginx serves the compiled production build of the **React 18 Vite** single-page application directly from `/var/www/3adela/client/dist`.
3. **API & Real-Time Duels:**
   * Browser API requests (`/api/*`) and real-time duel WebSockets (`/socket.io/*`) are proxied by Nginx to the local Node.js process running on port 5000 managed by **PM2**.
4. **Database Operations:**
   * The Express.js backend communicates with **Amazon RDS MySQL** in the private subnet across the internal VPC network (`10.0.11.0/24`) using encrypted credentials.
5. **Asset Uploads:**
   * When a player uploads an avatar or updates their profile picture, the backend streams the file directly to the **Amazon S3** bucket and stores the S3 URL in the `users` table in RDS.
6. **Codeforces Auto-Judging:**
   * The live watcher background service inside Node.js queries the Codeforces API every 1.5–3 seconds to verify competitive programming duel submissions in real time.

