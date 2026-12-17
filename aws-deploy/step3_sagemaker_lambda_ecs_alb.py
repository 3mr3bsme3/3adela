"""
Step 3 of 3adela Full AWS Deployment (eu-north-1):
1. Deploys trained LightGBM Fair-Play model to Amazon SageMaker (Serverless Endpoint).
2. Deploys AWS Lambda (3adela-fairplay-invoker) calling the SageMaker Endpoint.
3. Creates Amazon API Gateway (REST API) in front of Lambda + attaches Regional AWS WAF.
4. Creates Application Load Balancer (ALB) + Target Group + Listener + attaches Regional AWS WAF.
5. Registers Amazon ECS Task Definition & launches ECS Service behind the ALB,
   connected to Private RDS MySQL, Private S3 (via CloudFront), and SageMaker API Gateway.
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
    return json.loads(STATE_FILE.read_text(encoding="utf-8"))


def save_state(state):
    STATE_FILE.write_text(json.dumps(state, indent=2), encoding="utf-8")


def main():
    state = load_state()
    account_id = state["account_id"]
    bucket = state["s3_bucket"]

    sm = boto3.client("sagemaker", region_name=REGION)
    lam = boto3.client("lambda", region_name=REGION)
    apigw = boto3.client("apigateway", region_name=REGION)
    waf = boto3.client("wafv2", region_name=REGION)
    elbv2 = boto3.client("elbv2", region_name=REGION)
    ecs = boto3.client("ecs", region_name=REGION)
    rds = boto3.client("rds", region_name=REGION)
    logs = boto3.client("logs", region_name=REGION)

    # =========================================================================
    # 1. AMAZON SAGEMAKER (Model -> Serverless Config -> Endpoint)
    # =========================================================================
    sm_model_name = "3adela-fairplay-model"
    sm_cfg_name = "3adela-fairplay-serverless-cfg"
    sm_ep_name = "3adela-fairplay-endpoint"

    try:
        sm.describe_model(ModelName=sm_model_name)
        print(f"[SageMaker] Reusing model: {sm_model_name}")
    except ClientError:
        sm.create_model(
            ModelName=sm_model_name,
            PrimaryContainer={
                "Image": f"{state['ecr_sm_uri']}:latest",
                "ModelDataUrl": f"s3://{bucket}/models/model.tar.gz",
            },
            ExecutionRoleArn=state["sagemaker_role_arn"],
        )
        print(f"[SageMaker] Created model: {sm_model_name}")

    try:
        sm.describe_endpoint_config(EndpointConfigName=sm_cfg_name)
        print(f"[SageMaker] Reusing endpoint config: {sm_cfg_name}")
    except ClientError:
        sm.create_endpoint_config(
            EndpointConfigName=sm_cfg_name,
            ProductionVariants=[{
                "VariantName": "AllTraffic",
                "ModelName": sm_model_name,
                "ServerlessConfig": {
                    "MemorySizeInMB": 2048,
                    "MaxConcurrency": 5,
                },
            }],
        )
        print(f"[SageMaker] Created Serverless EndpointConfig: {sm_cfg_name}")

    try:
        ep = sm.describe_endpoint(EndpointName=sm_ep_name)
        print(f"[SageMaker] Existing endpoint {sm_ep_name}: status={ep['EndpointStatus']}")
    except ClientError:
        sm.create_endpoint(
            EndpointName=sm_ep_name,
            EndpointConfigName=sm_cfg_name,
        )
        print(f"[SageMaker] Creating Serverless Endpoint: {sm_ep_name} ...")

    state["sagemaker_endpoint"] = sm_ep_name
    save_state(state)

    # =========================================================================
    # 2. AWS LAMBDA (3adela-fairplay-invoker)
    # =========================================================================
    fn_name = "3adela-fairplay-invoker"
    zip_bytes = (REPO_ROOT / "ai/lambda/fairplay_lambda.zip").read_bytes()
    try:
        fn = lam.get_function(FunctionName=fn_name)["Configuration"]
        lam.update_function_code(FunctionName=fn_name, ZipFile=zip_bytes)
        print(f"[Lambda] Updated existing function: {fn_name}")
    except ClientError:
        fn = lam.create_function(
            FunctionName=fn_name,
            Runtime="python3.12",
            Role=state["lambda_role_arn"],
            Handler="fairplay_lambda.lambda_handler",
            Code={"ZipFile": zip_bytes},
            Description="Invokes 3adela SageMaker AI Fair-Play endpoint",
            Timeout=30,
            MemorySize=256,
            Environment={"Variables": {"SAGEMAKER_ENDPOINT_NAME": sm_ep_name}},
        )
        print(f"[Lambda] Created function: {fn_name}")
    fn_arn = fn["FunctionArn"]
    state["lambda_arn"] = fn_arn
    save_state(state)

    # =========================================================================
    # 3. AMAZON API GATEWAY (REST API) + REGIONAL AWS WAF
    # =========================================================================
    if not state.get("apigw_id"):
        api = apigw.create_rest_api(
            name="3adela-fairplay-api",
            description="Public API Gateway for 3adela AI Fair-Play Lambda + SageMaker (Protected by AWS WAF)",
            endpointConfiguration={"types": ["REGIONAL"]},
        )
        api_id = api["id"]
        root_id = apigw.get_resources(restApiId=api_id)["items"][0]["id"]
        pred_res = apigw.create_resource(restApiId=api_id, parentId=root_id, pathPart="predict")
        pred_id = pred_res["id"]

        for method in ("POST", "OPTIONS"):
            apigw.put_method(
                restApiId=api_id,
                resourceId=pred_id,
                httpMethod=method,
                authorizationType="NONE",
            )
            apigw.put_integration(
                restApiId=api_id,
                resourceId=pred_id,
                httpMethod=method,
                type="AWS_PROXY",
                integrationHttpMethod="POST",
                uri=f"arn:aws:apigateway:{REGION}:lambda:path/2015-03-31/functions/{fn_arn}/invocations",
            )

        try:
            lam.add_permission(
                FunctionName=fn_name,
                StatementId="AllowAPIGatewayInvoke",
                Action="lambda:InvokeFunction",
                Principal="apigateway.amazonaws.com",
                SourceArn=f"arn:aws:execute-api:{REGION}:{account_id}:{api_id}/*/*/predict",
            )
        except ClientError:
            pass

        apigw.create_deployment(restApiId=api_id, stageName="prod")
        state["apigw_id"] = api_id
        state["apigw_stage_arn"] = f"arn:aws:apigateway:{REGION}::/restapis/{api_id}/stages/prod"
        state["fairplay_api_url"] = f"https://{api_id}.execute-api.{REGION}.amazonaws.com/prod/predict"
        save_state(state)
        print(f"[APIGW] Deployed: {state['fairplay_api_url']}")

    # Attach Regional WAF to API Gateway stage
    try:
        waf.associate_web_acl(
            WebACLArn=state["regional_waf_arn"],
            ResourceArn=state["apigw_stage_arn"],
        )
        print(f"[WAF] Attached Regional WAF to API Gateway stage: {state['apigw_stage_arn']}")
    except ClientError as e:
        print(f"[WAF] APIGW association note: {e}")

    # =========================================================================
    # 4. APPLICATION LOAD BALANCER (ALB) + TARGET GROUP + REGIONAL AWS WAF
    # =========================================================================
    if not state.get("alb_arn"):
        alb = elbv2.create_load_balancer(
            Name="3adela-alb",
            Subnets=[state["public_subnet_1"], state["public_subnet_2"]],
            SecurityGroups=[state["alb_sg_id"]],
            Scheme="internet-facing",
            Type="application",
            IpAddressType="ipv4",
        )["LoadBalancers"][0]
        state["alb_arn"] = alb["LoadBalancerArn"]
        state["alb_dns"] = alb["DNSName"]
        save_state(state)
        print(f"[ALB] Created: http://{alb['DNSName']}")

    if not state.get("tg_arn"):
        tg = elbv2.create_target_group(
            Name="3adela-ecs-tg",
            Protocol="HTTP",
            Port=5000,
            VpcId=state["vpc_id"],
            HealthCheckProtocol="HTTP",
            HealthCheckPath="/api/health",
            HealthCheckIntervalSeconds=30,
            HealthyThresholdCount=2,
            UnhealthyThresholdCount=3,
            TargetType="instance",
        )["TargetGroups"][0]
        state["tg_arn"] = tg["TargetGroupArn"]
        save_state(state)

    if not state.get("listener_arn"):
        lst = elbv2.create_listener(
            LoadBalancerArn=state["alb_arn"],
            Protocol="HTTP",
            Port=80,
            DefaultActions=[{"Type": "forward", "TargetGroupArn": state["tg_arn"]}],
        )["Listeners"][0]
        state["listener_arn"] = lst["ListenerArn"]
        save_state(state)

    # Attach Regional WAF to ALB
    try:
        waf.associate_web_acl(
            WebACLArn=state["regional_waf_arn"],
            ResourceArn=state["alb_arn"],
        )
        print(f"[WAF] Attached Regional WAF to ALB: {state['alb_arn']}")
    except ClientError as e:
        print(f"[WAF] ALB association note: {e}")

    # =========================================================================
    # 5. WAIT FOR PRIVATE RDS MYSQL & SAGEMAKER ENDPOINT
    # =========================================================================
    print("[RDS] Waiting for private MySQL RDS instance to be available...")
    rds.get_waiter("db_instance_available").wait(DBInstanceIdentifier=state["rds_db_id"])
    db_info = rds.describe_db_instances(DBInstanceIdentifier=state["rds_db_id"])["DBInstances"][0]
    rds_endpoint = db_info["Endpoint"]["Address"]
    state["rds_endpoint"] = rds_endpoint
    save_state(state)
    print(f"[RDS] Available at private endpoint: {rds_endpoint}:3306")

    # =========================================================================
    # 6. AMAZON ECS TASK DEFINITION & SERVICE (Running behind ALB)
    # =========================================================================
    try:
        logs.create_log_group(logGroupName="/ecs/3adela-app")
    except ClientError:
        pass

    task_def = ecs.register_task_definition(
        family="3adela-app-task",
        networkMode="bridge",
        executionRoleArn=state["ecs_exec_role_arn"],
        taskRoleArn=state["ecs_exec_role_arn"],
        requiresCompatibilities=["EC2"],
        containerDefinitions=[{
            "name": "3adela-web",
            "image": f"{state['ecr_app_uri']}:latest",
            "cpu": 512,
            "memory": 512,
            "essential": True,
            "portMappings": [{"containerPort": 5000, "hostPort": 5000, "protocol": "tcp"}],
            "environment": [
                {"name": "NODE_ENV", "value": "production"},
                {"name": "PORT", "value": "5000"},
                {"name": "DB_HOST", "value": rds_endpoint},
                {"name": "DB_USER", "value": "admin"},
                {"name": "DB_PASSWORD", "value": os.environ.get("RDS_MASTER_PASSWORD", "AdelaSecurePass2026!")},
                {"name": "DB_NAME", "value": "adela_db"},
                {"name": "JWT_SECRET", "value": "3adela_prod_jwt_secret_2026"},
                {"name": "AWS_REGION", "value": REGION},
                {"name": "AWS_BUCKET_NAME", "value": bucket},
                {"name": "CLOUDFRONT_URL", "value": f"https://{state['cloudfront_domain']}"},
                {"name": "FAIRPLAY_API_URL", "value": state["fairplay_api_url"]},
            ],
            "logConfiguration": {
                "logDriver": "awslogs",
                "options": {
                    "awslogs-group": "/ecs/3adela-app",
                    "awslogs-region": REGION,
                    "awslogs-stream-prefix": "ecs",
                },
            },
        }],
    )["taskDefinition"]
    state["ecs_task_def_arn"] = task_def["taskDefinitionArn"]
    save_state(state)
    print(f"[ECS] Registered task definition: {task_def['taskDefinitionArn']}")

    svc_name = "3adela-app-service"
    existing_svcs = ecs.describe_services(cluster=state["ecs_cluster"], services=[svc_name]).get("services", [])
    active_svcs = [s for s in existing_svcs if s.get("status") == "ACTIVE"]
    if active_svcs:
        ecs.update_service(
            cluster=state["ecs_cluster"],
            service=svc_name,
            taskDefinition=task_def["taskDefinitionArn"],
            desiredCount=1,
            forceNewDeployment=True,
        )
        print(f"[ECS] Updated service: {svc_name}")
    else:
        ecs.create_service(
            cluster=state["ecs_cluster"],
            serviceName=svc_name,
            taskDefinition=task_def["taskDefinitionArn"],
            desiredCount=1,
            launchType="EC2",
            loadBalancers=[{
                "targetGroupArn": state["tg_arn"],
                "containerName": "3adela-web",
                "containerPort": 5000,
            }],
            healthCheckGracePeriodSeconds=60,
        )
        print(f"[ECS] Created service: {svc_name}")
    state["ecs_service"] = svc_name
    save_state(state)

    # Wait for SageMaker Endpoint to be InService
    print("[SageMaker] Waiting for Serverless Endpoint to become InService...")
    sm.get_waiter("endpoint_in_service").wait(EndpointName=sm_ep_name)
    print(f"[SageMaker] Endpoint {sm_ep_name} is IN SERVICE!")

    print("\n============================================================")
    print(" 3ADELA FULL AWS DEPLOYMENT COMPLETE!")
    print("============================================================")
    print(json.dumps({
        "Live_App_ALB_URL": f"http://{state['alb_dns']}",
        "EC2_Elastic_IP": state.get("elastic_ip"),
        "CloudFront_S3_CDN_URL": f"https://{state['cloudfront_domain']}/assets/logo_3adela.svg",
        "SageMaker_Endpoint": state["sagemaker_endpoint"],
        "FairPlay_APIGW_WAF_URL": state["fairplay_api_url"],
        "Private_RDS_Endpoint": state["rds_endpoint"],
        "Regional_WAF_ARN": state["regional_waf_arn"],
        "CloudFront_WAF_ARN": state["cloudfront_waf_arn"],
    }, indent=2))


if __name__ == "__main__":
    main()
