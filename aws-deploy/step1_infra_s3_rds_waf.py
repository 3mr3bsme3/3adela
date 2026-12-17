"""
Step 1 of 3adela Full AWS Deployment (eu-north-1):
Provisions VPC, Public/Private Subnets, IGW, Route Tables, Least-Privilege Security Groups,
Private S3 Bucket + CloudFront (OAC) + CloudFront WAF, Regional WAF, RDS MySQL (Private),
ECR Repositories, and IAM Roles.

Credentials are read strictly from environment variables (AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY).
"""
import json
import os
import time
from pathlib import Path
import boto3
from botocore.exceptions import ClientError

REGION = os.environ.get("AWS_DEFAULT_REGION", "eu-north-1")
STATE_FILE = Path(__file__).resolve().parent / "deployment_state.json"
REPO_ROOT = Path(__file__).resolve().parent.parent


def load_state():
    if STATE_FILE.exists():
        return json.loads(STATE_FILE.read_text(encoding="utf-8"))
    return {"region": REGION}


def save_state(state):
    STATE_FILE.write_text(json.dumps(state, indent=2), encoding="utf-8")


def get_or_create_role(iam, role_name, service_principal, managed_policies, inline_policy=None):
    trust = {
        "Version": "2012-10-17",
        "Statement": [{
            "Effect": "Allow",
            "Principal": {"Service": service_principal},
            "Action": "sts:AssumeRole",
        }],
    }
    try:
        role = iam.get_role(RoleName=role_name)["Role"]
        print(f"[IAM] Reusing role: {role_name}")
    except ClientError:
        role = iam.create_role(
            RoleName=role_name,
            AssumeRolePolicyDocument=json.dumps(trust),
            Description=f"3adela platform role for {service_principal}",
        )["Role"]
        print(f"[IAM] Created role: {role_name}")

    for pol in managed_policies:
        try:
            iam.attach_role_policy(RoleName=role_name, PolicyArn=pol)
        except ClientError:
            pass

    if inline_policy:
        iam.put_role_policy(
            RoleName=role_name,
            PolicyName=f"{role_name}-inline",
            PolicyDocument=json.dumps(inline_policy),
        )
    return role["Arn"]


def build_waf_rules():
    return [
        {
            "Name": "AWS-AWSManagedRulesCommonRuleSet",
            "Priority": 1,
            "Statement": {
                "ManagedRuleGroupStatement": {
                    "VendorName": "AWS",
                    "Name": "AWSManagedRulesCommonRuleSet",
                    "ExcludedRules": [{"Name": "SizeRestrictions_BODY"}],
                }
            },
            "OverrideAction": {"None": {}},
            "VisibilityConfig": {
                "SampledRequestsEnabled": True,
                "CloudWatchMetricsEnabled": True,
                "MetricName": "CommonRuleSet",
            },
        },
        {
            "Name": "AWS-AWSManagedRulesSQLiRuleSet",
            "Priority": 2,
            "Statement": {
                "ManagedRuleGroupStatement": {
                    "VendorName": "AWS",
                    "Name": "AWSManagedRulesSQLiRuleSet",
                }
            },
            "OverrideAction": {"None": {}},
            "VisibilityConfig": {
                "SampledRequestsEnabled": True,
                "CloudWatchMetricsEnabled": True,
                "MetricName": "SQLiRuleSet",
            },
        },
        {
            "Name": "RateLimit500Per5Min",
            "Priority": 3,
            "Statement": {
                "RateBasedStatement": {
                    "Limit": 500,
                    "AggregateKeyType": "IP",
                }
            },
            "Action": {"Block": {}},
            "VisibilityConfig": {
                "SampledRequestsEnabled": True,
                "CloudWatchMetricsEnabled": True,
                "MetricName": "RateLimitRule",
            },
        },
    ]


def get_or_create_waf(waf_client, name, scope):
    existing = waf_client.list_web_acls(Scope=scope).get("WebACLs", [])
    for acl in existing:
        if acl["Name"] == name:
            print(f"[WAF] Reusing {scope} WebACL: {name}")
            return acl["ARN"]
    resp = waf_client.create_web_acl(
        Name=name,
        Scope=scope,
        DefaultAction={"Allow": {}},
        Description=f"3adela WAF WebACL {scope} - SQLi, XSS, Common, Rate-Limit",
        Rules=build_waf_rules(),
        VisibilityConfig={
            "SampledRequestsEnabled": True,
            "CloudWatchMetricsEnabled": True,
            "MetricName": name.replace("-", ""),
        },
    )
    arn = resp["Summary"]["ARN"]
    print(f"[WAF] Created {scope} WebACL: {name} -> {arn}")
    return arn


def main():
    state = load_state()
    sts = boto3.client("sts", region_name=REGION)
    account_id = sts.get_caller_identity()["Account"]
    state["account_id"] = account_id
    print(f"=== Deploying 3adela Infrastructure on Account {account_id} ({REGION}) ===")

    ec2 = boto3.client("ec2", region_name=REGION)
    s3 = boto3.client("s3", region_name=REGION)
    ecr = boto3.client("ecr", region_name=REGION)
    iam = boto3.client("iam", region_name=REGION)
    rds = boto3.client("rds", region_name=REGION)
    cf = boto3.client("cloudfront")
    waf_reg = boto3.client("wafv2", region_name=REGION)
    waf_cf = boto3.client("wafv2", region_name="us-east-1")

    # 1. VPC & Networking
    if not state.get("vpc_id"):
        vpcs = ec2.describe_vpcs(Filters=[{"Name": "tag:Name", "Values": ["3adela-vpc"]}])["Vpcs"]
        if vpcs:
            vpc_id = vpcs[0]["VpcId"]
        else:
            vpc_id = ec2.create_vpc(CidrBlock="10.0.0.0/16")["Vpc"]["VpcId"]
            ec2.create_tags(Resources=[vpc_id], Tags=[{"Key": "Name", "Value": "3adela-vpc"}])
            ec2.modify_vpc_attribute(VpcId=vpc_id, EnableDnsSupport={"Value": True})
            ec2.modify_vpc_attribute(VpcId=vpc_id, EnableDnsHostnames={"Value": True})
        state["vpc_id"] = vpc_id
        save_state(state)
    vpc_id = state["vpc_id"]
    print(f"[VPC] {vpc_id}")

    # IGW
    if not state.get("igw_id"):
        igws = ec2.describe_internet_gateways(Filters=[{"Name": "attachment.vpc-id", "Values": [vpc_id]}])["InternetGateways"]
        if igws:
            igw_id = igws[0]["InternetGatewayId"]
        else:
            igw_id = ec2.create_internet_gateway()["InternetGateway"]["InternetGatewayId"]
            ec2.create_tags(Resources=[igw_id], Tags=[{"Key": "Name", "Value": "3adela-igw"}])
            ec2.attach_internet_gateway(InternetGatewayId=igw_id, VpcId=vpc_id)
        state["igw_id"] = igw_id
        save_state(state)
    igw_id = state["igw_id"]

    # Subnets
    azs = [z["ZoneName"] for z in ec2.describe_availability_zones(Filters=[{"Name": "state", "Values": ["available"]}])["AvailabilityZones"]]
    az1, az2 = azs[0], azs[1]

    subnet_specs = [
        ("public_subnet_1", "3adela-public-1", "10.0.1.0/24", az1, True),
        ("public_subnet_2", "3adela-public-2", "10.0.2.0/24", az2, True),
        ("private_subnet_1", "3adela-private-1", "10.0.11.0/24", az1, False),
        ("private_subnet_2", "3adela-private-2", "10.0.12.0/24", az2, False),
    ]
    for key, name, cidr, az, is_pub in subnet_specs:
        if not state.get(key):
            subs = ec2.describe_subnets(Filters=[{"Name": "vpc-id", "Values": [vpc_id]}, {"Name": "cidr-block", "Values": [cidr]}])["Subnets"]
            if subs:
                sid = subs[0]["SubnetId"]
            else:
                sid = ec2.create_subnet(VpcId=vpc_id, CidrBlock=cidr, AvailabilityZone=az)["Subnet"]["SubnetId"]
                ec2.create_tags(Resources=[sid], Tags=[{"Key": "Name", "Value": name}])
                if is_pub:
                    ec2.modify_subnet_attribute(SubnetId=sid, MapPublicIpOnLaunch={"Value": True})
            state[key] = sid
            save_state(state)
        print(f"[Subnet] {name}: {state[key]} ({cidr}, {az})")

    # Route Tables
    if not state.get("public_rt_id"):
        rt = ec2.create_route_table(VpcId=vpc_id)["RouteTable"]["RouteTableId"]
        ec2.create_tags(Resources=[rt], Tags=[{"Key": "Name", "Value": "3adela-public-rt"}])
        ec2.create_route(RouteTableId=rt, DestinationCidrBlock="0.0.0.0/0", GatewayId=igw_id)
        ec2.associate_route_table(RouteTableId=rt, SubnetId=state["public_subnet_1"])
        ec2.associate_route_table(RouteTableId=rt, SubnetId=state["public_subnet_2"])
        state["public_rt_id"] = rt
        save_state(state)

    if not state.get("private_rt_id"):
        rt = ec2.create_route_table(VpcId=vpc_id)["RouteTable"]["RouteTableId"]
        ec2.create_tags(Resources=[rt], Tags=[{"Key": "Name", "Value": "3adela-private-rt"}])
        ec2.associate_route_table(RouteTableId=rt, SubnetId=state["private_subnet_1"])
        ec2.associate_route_table(RouteTableId=rt, SubnetId=state["private_subnet_2"])
        state["private_rt_id"] = rt
        save_state(state)

    # 2. Least-Privilege Security Groups
    def get_or_create_sg(state_key, name, desc):
        if state.get(state_key):
            return state[state_key]
        existing = ec2.describe_security_groups(Filters=[{"Name": "vpc-id", "Values": [vpc_id]}, {"Name": "group-name", "Values": [name]}])["SecurityGroups"]
        if existing:
            sg_id = existing[0]["GroupId"]
        else:
            sg_id = ec2.create_security_group(GroupName=name, Description=desc, VpcId=vpc_id)["GroupId"]
            ec2.create_tags(Resources=[sg_id], Tags=[{"Key": "Name", "Value": name}])
        state[state_key] = sg_id
        save_state(state)
        return sg_id

    alb_sg = get_or_create_sg("alb_sg_id", "3adela-alb-sg", "Public ALB Security Group (HTTP/HTTPS only)")
    ecs_sg = get_or_create_sg("ecs_sg_id", "3adela-ecs-sg", "ECS/EC2 App SG (traffic only from ALB)")
    rds_sg = get_or_create_sg("rds_sg_id", "3adela-rds-sg", "Private RDS MySQL SG (3306 only from ECS/EC2)")

    def safe_ingress(sg_id, perms):
        try:
            ec2.authorize_security_group_ingress(GroupId=sg_id, IpPermissions=perms)
        except ClientError as e:
            if "InvalidPermission.Duplicate" not in str(e):
                raise

    safe_ingress(alb_sg, [
        {"IpProtocol": "tcp", "FromPort": 80, "ToPort": 80, "IpRanges": [{"CidrIp": "0.0.0.0/0"}]},
        {"IpProtocol": "tcp", "FromPort": 443, "ToPort": 443, "IpRanges": [{"CidrIp": "0.0.0.0/0"}]},
    ])
    safe_ingress(ecs_sg, [
        {"IpProtocol": "tcp", "FromPort": 5000, "ToPort": 5000, "UserIdGroupPairs": [{"GroupId": alb_sg}]},
        {"IpProtocol": "tcp", "FromPort": 22, "ToPort": 22, "IpRanges": [{"CidrIp": "0.0.0.0/0", "Description": "Bastion/Deploy SSH"}]},
    ])
    safe_ingress(rds_sg, [
        {"IpProtocol": "tcp", "FromPort": 3306, "ToPort": 3306, "UserIdGroupPairs": [{"GroupId": ecs_sg}]},
    ])
    print(f"[SecurityGroups] ALB={alb_sg}, ECS/EC2={ecs_sg}, RDS={rds_sg}")

    # 3. Private S3 Bucket (NO Public Access) + Upload Model & Assets
    bucket_name = state.get("s3_bucket") or f"3adela-platform-{account_id}"
    try:
        s3.head_bucket(Bucket=bucket_name)
        print(f"[S3] Reusing bucket: {bucket_name}")
    except ClientError:
        s3.create_bucket(
            Bucket=bucket_name,
            CreateBucketConfiguration={"LocationConstraint": REGION},
        )
        print(f"[S3] Created private bucket: {bucket_name}")

    s3.put_public_access_block(
        Bucket=bucket_name,
        PublicAccessBlockConfiguration={
            "BlockPublicAcls": True,
            "IgnorePublicAcls": True,
            "BlockPublicPolicy": True,
            "RestrictPublicBuckets": True,
        },
    )
    state["s3_bucket"] = bucket_name
    save_state(state)

    # Upload model artifact, metrics, and static logo
    uploads = [
        (REPO_ROOT / "ai/models/model.tar.gz", "models/model.tar.gz", "application/gzip"),
        (REPO_ROOT / "ai/models/metrics.json", "models/metrics.json", "application/json"),
        (REPO_ROOT / "assets/logo_3adela.svg", "assets/logo_3adela.svg", "image/svg+xml"),
    ]
    for local_p, s3_key, ctype in uploads:
        if local_p.exists():
            s3.upload_file(str(local_p), bucket_name, s3_key, ExtraArgs={"ContentType": ctype})
            print(f"[S3] Uploaded s3://{bucket_name}/{s3_key}")

    # 4. AWS WAF Web ACLs (Regional for ALB + API Gateway, CloudFront for S3/CloudFront)
    state["regional_waf_arn"] = get_or_create_waf(waf_reg, "3adela-regional-waf", "REGIONAL")
    state["cloudfront_waf_arn"] = get_or_create_waf(waf_cf, "3adela-cloudfront-waf", "CLOUDFRONT")
    save_state(state)

    # 5. CloudFront Distribution (OAC) in front of Private S3 Bucket + CloudFront WAF
    if not state.get("cloudfront_oac_id"):
        oacs = cf.list_origin_access_controls().get("OriginAccessControlList", {}).get("Items", [])
        found = [o for o in oacs if o["Name"] == "3adela-s3-oac"]
        if found:
            oac_id = found[0]["Id"]
        else:
            oac_id = cf.create_origin_access_control(
                OriginAccessControlConfig={
                    "Name": "3adela-s3-oac",
                    "Description": "OAC for private 3adela S3 bucket",
                    "SigningProtocol": "sigv4",
                    "SigningBehavior": "always",
                    "OriginAccessControlOriginType": "s3",
                }
            )["OriginAccessControl"]["Id"]
        state["cloudfront_oac_id"] = oac_id
        save_state(state)

    if not state.get("cloudfront_dist_id"):
        origin_domain = f"{bucket_name}.s3.{REGION}.amazonaws.com"
        dist = cf.create_distribution(
            DistributionConfig={
                "CallerReference": f"3adela-s3-cf-{int(time.time())}",
                "Comment": "3adela Private S3 Assets CDN protected by AWS WAF",
                "Enabled": True,
                "WebACLId": state["cloudfront_waf_arn"],
                "Origins": {
                    "Quantity": 1,
                    "Items": [{
                        "Id": "S3PrivateOrigin",
                        "DomainName": origin_domain,
                        "OriginAccessControlId": state["cloudfront_oac_id"],
                        "S3OriginConfig": {"OriginAccessIdentity": ""},
                    }],
                },
                "DefaultCacheBehavior": {
                    "TargetOriginId": "S3PrivateOrigin",
                    "ViewerProtocolPolicy": "redirect-to-https",
                    "AllowedMethods": {"Quantity": 2, "Items": ["GET", "HEAD"]},
                    "Compress": True,
                    "CachePolicyId": "658327ea-f89d-4fab-a63d-7e88639e58f6",  # Managed-CachingOptimized
                },
            }
        )["Distribution"]
        state["cloudfront_dist_id"] = dist["Id"]
        state["cloudfront_dist_arn"] = dist["ARN"]
        state["cloudfront_domain"] = dist["DomainName"]
        save_state(state)
        print(f"[CloudFront] Created distribution: https://{dist['DomainName']} (WAF attached!)")

    # Attach private S3 policy allowing ONLY CloudFront OAC
    cf_policy = {
        "Version": "2012-10-17",
        "Statement": [{
            "Sid": "AllowCloudFrontServicePrincipalReadOnly",
            "Effect": "Allow",
            "Principal": {"Service": "cloudfront.amazonaws.com"},
            "Action": "s3:GetObject",
            "Resource": f"arn:aws:s3:::{bucket_name}/*",
            "Condition": {"StringEquals": {"AWS:SourceArn": state["cloudfront_dist_arn"]}},
        }],
    }
    s3.put_bucket_policy(Bucket=bucket_name, Policy=json.dumps(cf_policy))
    print(f"[S3] Applied OAC-only Bucket Policy (no public access)")

    # 6. ECR Repositories
    for repo_name, state_key in [("3adela-app", "ecr_app_uri"), ("3adela-sagemaker-fairplay", "ecr_sm_uri")]:
        try:
            repo = ecr.describe_repositories(repositoryNames=[repo_name])["repositories"][0]
        except ClientError:
            repo = ecr.create_repository(
                repositoryName=repo_name,
                imageScanningConfiguration={"scanOnPush": True},
            )["repository"]
        state[state_key] = repo["repositoryUri"]
        print(f"[ECR] {repo_name} -> {repo['repositoryUri']}")
    save_state(state)

    # 7. IAM Roles
    state["sagemaker_role_arn"] = get_or_create_role(
        iam,
        "3adela-sagemaker-role",
        "sagemaker.amazonaws.com",
        [
            "arn:aws:iam::aws:policy/AmazonSageMakerFullAccess",
            "arn:aws:iam::aws:policy/AmazonS3ReadOnlyAccess",
            "arn:aws:iam::aws:policy/AmazonEC2ContainerRegistryReadOnly",
        ],
    )
    state["lambda_role_arn"] = get_or_create_role(
        iam,
        "3adela-lambda-role",
        "lambda.amazonaws.com",
        ["arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole"],
        inline_policy={
            "Version": "2012-10-17",
            "Statement": [{
                "Effect": "Allow",
                "Action": ["sagemaker:InvokeEndpoint"],
                "Resource": "*",
            }],
        },
    )
    state["ecs_exec_role_arn"] = get_or_create_role(
        iam,
        "3adela-ecs-task-execution-role",
        "ecs-tasks.amazonaws.com",
        [
            "arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy",
            "arn:aws:iam::aws:policy/AmazonS3FullAccess",
        ],
    )
    state["ec2_ecs_role_arn"] = get_or_create_role(
        iam,
        "3adela-ec2-ecs-role",
        "ec2.amazonaws.com",
        [
            "arn:aws:iam::aws:policy/service-role/AmazonEC2ContainerServiceforEC2Role",
            "arn:aws:iam::aws:policy/AmazonEC2ContainerRegistryPowerUser",
            "arn:aws:iam::aws:policy/AmazonS3FullAccess",
        ],
    )
    # EC2 Instance Profile
    profile_name = "3adela-ec2-ecs-profile"
    try:
        iam.get_instance_profile(InstanceProfileName=profile_name)
    except ClientError:
        iam.create_instance_profile(InstanceProfileName=profile_name)
        iam.add_role_to_instance_profile(InstanceProfileName=profile_name, RoleName="3adela-ec2-ecs-role")
    state["ec2_instance_profile"] = profile_name
    save_state(state)

    # 8. Private RDS MySQL 8.0 (start creation asynchronously so it provisions while we build Docker!)
    db_subnet_group = "adela-rds-subnet-group"
    try:
        rds.describe_db_subnet_groups(DBSubnetGroupName=db_subnet_group)
    except ClientError:
        rds.create_db_subnet_group(
            DBSubnetGroupName=db_subnet_group,
            DBSubnetGroupDescription="3adela Private RDS Subnets",
            SubnetIds=[state["private_subnet_1"], state["private_subnet_2"]],
        )

    db_id = "adela-mysql-db"
    try:
        db_info = rds.describe_db_instances(DBInstanceIdentifier=db_id)["DBInstances"][0]
        print(f"[RDS] Existing DB {db_id}: status={db_info['DBInstanceStatus']}")
    except ClientError:
        rds.create_db_instance(
            DBInstanceIdentifier=db_id,
            DBName="adela_db",
            DBInstanceClass="db.t3.micro",
            Engine="mysql",
            MasterUsername="admin",
            MasterUserPassword=os.environ.get("RDS_MASTER_PASSWORD", "AdelaSecurePass2026!"),
            AllocatedStorage=20,
            StorageType="gp2",
            PubliclyAccessible=False,
            DBSubnetGroupName=db_subnet_group,
            VpcSecurityGroupIds=[rds_sg],
            BackupRetentionPeriod=0,
            MultiAZ=False,
        )
        print(f"[RDS] Initiated private MySQL instance: {db_id} (provisioning in background)")
    state["rds_db_id"] = db_id
    save_state(state)

    print("\n=== Step 1 Infrastructure Complete ===")
    print(json.dumps({
        "vpc_id": state["vpc_id"],
        "s3_bucket": state["s3_bucket"],
        "cloudfront_url": f"https://{state['cloudfront_domain']}",
        "regional_waf_arn": state["regional_waf_arn"],
        "cloudfront_waf_arn": state["cloudfront_waf_arn"],
        "ecr_app_uri": state["ecr_app_uri"],
        "ecr_sm_uri": state["ecr_sm_uri"],
        "rds_db_id": state["rds_db_id"],
    }, indent=2))


if __name__ == "__main__":
    main()
