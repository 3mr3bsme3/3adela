"""
Step 2 of 3adela Full AWS Deployment (eu-north-1):
1. Creates ECS Cluster (3adela-cluster).
2. Uploads clean source archive (3adela-src.tar.gz) to private S3 bucket.
3. Launches ECS-Optimized EC2 instance (t3.medium) in Public Subnet 1 with an Elastic IP.
4. EC2 UserData automatically joins ECS Cluster, builds both Docker images
   (3adela-app and 3adela-sagemaker-fairplay), and pushes them to Amazon ECR.
"""
import json
import os
import tarfile
import time
from pathlib import Path
import boto3
from botocore.exceptions import ClientError

REGION = os.environ.get("AWS_DEFAULT_REGION", "eu-north-1")
STATE_FILE = Path(__file__).resolve().parent / "deployment_state.json"
REPO_ROOT = Path(__file__).resolve().parent.parent

EXCLUDE_DIRS = {".git", "node_modules", ".venv", "venv", "__pycache__", "data", "dist", "build", ".vite", "isnpiration", "docs"}
EXCLUDE_EXTS = {".pem", ".pdf", ".parquet", ".zip", ".gz"}


def load_state():
    return json.loads(STATE_FILE.read_text(encoding="utf-8"))


def save_state(state):
    STATE_FILE.write_text(json.dumps(state, indent=2), encoding="utf-8")


def create_source_tarball(out_path: Path):
    def tar_filter(ti: tarfile.TarInfo):
        parts = Path(ti.name).parts
        if any(p in EXCLUDE_DIRS for p in parts):
            return None
        p = Path(ti.name)
        if p.suffix.lower() in EXCLUDE_EXTS and p.name != "fairplay_pipeline.joblib":
            return None
        return ti

    with tarfile.open(out_path, "w:gz") as tf:
        for item in ["Dockerfile", ".dockerignore", "client", "server", "database", "ai/fairplay_features.py", "ai/sagemaker"]:
            full = REPO_ROOT / item
            if full.exists():
                tf.add(full, arcname=item, filter=tar_filter)
    size_mb = out_path.stat().st_size / (1024 * 1024)
    print(f"[Bundle] Created {out_path.name} ({size_mb:.2f} MB)")


def main():
    state = load_state()
    account_id = state["account_id"]
    bucket = state["s3_bucket"]

    ec2 = boto3.client("ec2", region_name=REGION)
    ecs = boto3.client("ecs", region_name=REGION)
    s3 = boto3.client("s3", region_name=REGION)
    ssm = boto3.client("ssm", region_name=REGION)

    # 1. Create ECS Cluster
    cluster_name = "3adela-cluster"
    try:
        resp = ecs.describe_clusters(clusters=[cluster_name])
        active = [c for c in resp.get("clusters", []) if c.get("status") == "ACTIVE"]
        if not active:
            ecs.create_cluster(clusterName=cluster_name)
            print(f"[ECS] Created cluster: {cluster_name}")
        else:
            print(f"[ECS] Reusing cluster: {cluster_name}")
    except ClientError:
        ecs.create_cluster(clusterName=cluster_name)
    state["ecs_cluster"] = cluster_name
    save_state(state)

    # 2. Bundle and upload source archive to S3
    tar_path = Path(__file__).resolve().parent / "3adela-src.tar.gz"
    create_source_tarball(tar_path)
    s3.upload_file(str(tar_path), bucket, "deploy/3adela-src.tar.gz")
    print(f"[S3] Uploaded s3://{bucket}/deploy/3adela-src.tar.gz")
    tar_path.unlink(missing_ok=True)

    # 3. Create EC2 KeyPair
    key_name = "3adela-key-eu-north"
    pem_path = Path(__file__).resolve().parent / f"{key_name}.pem"
    try:
        ec2.describe_key_pairs(KeyNames=[key_name])
        print(f"[EC2] Reusing key pair: {key_name}")
    except ClientError:
        kp = ec2.create_key_pair(KeyName=key_name)
        pem_path.write_text(kp["KeyMaterial"], encoding="utf-8")
        print(f"[EC2] Created key pair: {key_name} -> {pem_path}")
    state["key_name"] = key_name

    # 4. Launch ECS-Optimized EC2 Instance (t3.medium) with UserData to build & push ECR images
    if not state.get("ec2_instance_id"):
        ami_id = ssm.get_parameter(
            Name="/aws/service/ecs/optimized-ami/amazon-linux-2023/recommended/image_id"
        )["Parameter"]["Value"]
        print(f"[EC2] Latest ECS-Optimized AL2023 AMI: {ami_id}")

        ecr_registry = f"{account_id}.dkr.ecr.{REGION}.amazonaws.com"
        ecr_app = state["ecr_app_uri"]
        ecr_sm = state["ecr_sm_uri"]

        user_data = f"""#!/bin/bash
set -euxo pipefail
exec > /var/log/3adela-bootstrap.log 2>&1

# Add 2GB swap so Docker Vite build runs smoothly on Free-Tier t3.micro
fallocate -l 2G /swapfile || dd if=/dev/zero of=/swapfile bs=1M count=2048
chmod 600 /swapfile
mkswap /swapfile
swapon /swapfile

# Register with ECS cluster
echo "ECS_CLUSTER={cluster_name}" >> /etc/ecs/ecs.config
systemctl enable --now docker
systemctl enable --now ecs || true

# Install MySQL client for RDS init if needed
dnf install -y mariadb105 tar gzip || true

# Download source bundle from private S3
mkdir -p /opt/3adela-build
cd /opt/3adela-build
aws s3 cp s3://{bucket}/deploy/3adela-src.tar.gz ./3adela-src.tar.gz --region {REGION}
tar -xzf 3adela-src.tar.gz

# Login to ECR
aws ecr get-login-password --region {REGION} | docker login --username AWS --password-stdin {ecr_registry}

# Build & Push SageMaker Fair-Play Inference Image
docker build -f ai/sagemaker/Dockerfile -t {ecr_sm}:latest .
docker push {ecr_sm}:latest

# Build & Push 3adela Main App Image (React + Node.js)
docker build -f Dockerfile -t {ecr_app}:latest .
docker push {ecr_app}:latest

# Signal build completion to S3
echo "BUILD_OK $(date -u)" > /tmp/build_done.txt
aws s3 cp /tmp/build_done.txt s3://{bucket}/deploy/build_done.txt --region {REGION}
aws s3 cp /var/log/3adela-bootstrap.log s3://{bucket}/deploy/bootstrap.log --region {REGION}
"""
        # Wait briefly for IAM instance profile propagation
        time.sleep(8)
        run = ec2.run_instances(
            ImageId=ami_id,
            InstanceType="t3.micro",
            MinCount=1,
            MaxCount=1,
            KeyName=key_name,
            SecurityGroupIds=[state["ecs_sg_id"]],
            SubnetId=state["public_subnet_1"],
            IamInstanceProfile={"Name": state["ec2_instance_profile"]},
            UserData=user_data,
            BlockDeviceMappings=[{
                "DeviceName": "/dev/xvda",
                "Ebs": {"VolumeSize": 30, "VolumeType": "gp3", "DeleteOnTermination": True},
            }],
            TagSpecifications=[{
                "ResourceType": "instance",
                "Tags": [{"Key": "Name", "Value": "3adela-ecs-ec2-host"}],
            }],
        )
        inst_id = run["Instances"][0]["InstanceId"]
        state["ec2_instance_id"] = inst_id
        save_state(state)
        print(f"[EC2] Launched instance: {inst_id}, waiting until running...")
        ec2.get_waiter("instance_running").wait(InstanceIds=[inst_id])
        print(f"[EC2] Instance {inst_id} is RUNNING!")

    # 5. Allocate & Associate Elastic IP
    if not state.get("elastic_ip"):
        alloc = ec2.allocate_address(Domain="vpc")
        ec2.create_tags(Resources=[alloc["AllocationId"]], Tags=[{"Key": "Name", "Value": "3adela-ec2-eip"}])
        ec2.associate_address(InstanceId=state["ec2_instance_id"], AllocationId=alloc["AllocationId"])
        state["elastic_ip"] = alloc["PublicIp"]
        state["elastic_ip_alloc_id"] = alloc["AllocationId"]
        save_state(state)
        print(f"[EIP] Allocated & Associated Elastic IP: {alloc['PublicIp']} -> {state['ec2_instance_id']}")
    else:
        print(f"[EIP] Reusing Elastic IP: {state['elastic_ip']}")

    print("\n[WAIT] Waiting for EC2 Docker builds & ECR pushes to complete (polling S3 marker)...")
    for i in range(60):
        try:
            s3.head_object(Bucket=bucket, Key="deploy/build_done.txt")
            print("[OK] Both Docker images (3adela-app & 3adela-sagemaker-fairplay) built and pushed to ECR!")
            break
        except ClientError:
            if i % 4 == 0:
                print(f"  ... still building Docker images on EC2 ({i*15}s elapsed)")
            time.sleep(15)
    else:
        print("[WARN] Timed out waiting for build_done.txt — check s3://{bucket}/deploy/bootstrap.log")


if __name__ == "__main__":
    main()
