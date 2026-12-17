"""
Issues a free trusted Let's Encrypt SSL certificate for 3adela.duckdns.org
using ACME HTTP-01 validation via a temporary ALB fixed-response rule,
imports the certificate into AWS ACM (eu-north-1), adds an HTTPS (:443) Listener
to 3adela-alb, and redirects HTTP (:80) -> HTTPS (:443).
"""
import json
import os
import time
from pathlib import Path

import boto3
import josepy as jose
from acme import challenges, client, crypto_util, messages
from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.x509.oid import NameOID

REGION = os.environ.get("AWS_DEFAULT_REGION", "eu-north-1")
DOMAIN = "3adela.duckdns.org"
DIRECTORY_URL = "https://acme-v02.api.letsencrypt.org/directory"
STATE_FILE = Path(__file__).resolve().parent / "deployment_state.json"


def load_state():
    return json.loads(STATE_FILE.read_text(encoding="utf-8"))


def save_state(state):
    STATE_FILE.write_text(json.dumps(state, indent=2), encoding="utf-8")


def main():
    state = load_state()
    elbv2 = boto3.client("elbv2", region_name=REGION)
    acm = boto3.client("acm", region_name=REGION)

    http_listener_arn = state["listener_arn"]
    alb_arn = state["alb_arn"]
    tg_arn = state["tg_arn"]

    print(f"=== Issuing Let's Encrypt SSL Certificate for {DOMAIN} ===")

    # 1. Generate ACME account key
    acc_key = jose.JWKRSA(
        key=rsa.generate_private_key(public_exponent=65537, key_size=2048)
    )
    net = client.ClientNetwork(acc_key, user_agent="3adela-acme-client/1.0")
    directory = client.ClientV2.get_directory(DIRECTORY_URL, net)
    acme_client = client.ClientV2(directory, net=net)
    acme_client.new_account(
        messages.NewRegistration.from_data(terms_of_service_agreed=True)
    )
    print("[ACME] Registered temporary ACME account")

    # 2. Generate Domain Private Key & CSR
    domain_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    domain_key_pem = domain_key.private_bytes(
        encoding=serialization.Encoding.PEM,
        format=serialization.PrivateFormat.TraditionalOpenSSL,
        encryption_algorithm=serialization.NoEncryption(),
    )

    csr = (
        x509.CertificateSigningRequestBuilder()
        .subject_name(x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, DOMAIN)]))
        .add_extension(
            x509.SubjectAlternativeName([x509.DNSName(DOMAIN)]),
            critical=False,
        )
        .sign(domain_key, hashes.SHA256())
    )
    csr_pem = csr.public_bytes(serialization.Encoding.PEM)

    # 3. Create Order & find HTTP-01 challenge
    order = acme_client.new_order(csr_pem)
    authz = order.authorizations[0]
    http_chall = None
    for ch in authz.body.challenges:
        if isinstance(ch.chall, challenges.HTTP01):
            http_chall = ch
            break
    if not http_chall:
        raise RuntimeError("No HTTP-01 challenge offered by Let's Encrypt")

    response, validation = http_chall.response_and_validation(acc_key)
    chall_path = http_chall.chall.path  # /.well-known/acme-challenge/<token>
    print(f"[ACME] HTTP-01 challenge path: {chall_path}")

    # 4. Create temporary ALB fixed-response rule on port 80
    rule_arn = None
    try:
        rule_resp = elbv2.create_rule(
            ListenerArn=http_listener_arn,
            Conditions=[{"Field": "path-pattern", "Values": [chall_path]}],
            Priority=1,
            Actions=[{
                "Type": "fixed-response",
                "FixedResponseConfig": {
                    "StatusCode": "200",
                    "ContentType": "text/plain",
                    "MessageBody": validation,
                },
            }],
        )
        rule_arn = rule_resp["Rules"][0]["RuleArn"]
        print(f"[ALB] Created temporary ACME challenge rule: {rule_arn}")

        # Wait until ALB rule propagates and returns exact validation body
        import urllib.request
        check_url = f"http://{DOMAIN}{chall_path}"
        for attempt in range(15):
            time.sleep(3)
            try:
                with urllib.request.urlopen(check_url, timeout=5) as resp:
                    body = resp.read().decode("utf-8", errors="ignore").strip()
                    if body == validation:
                        print(f"[ALB] Rule propagated & verified on attempt {attempt + 1}!")
                        break
                    print(f"[ALB] Waiting for propagation (got {len(body)} bytes)...")
            except Exception as e:
                print(f"[ALB] Probe attempt {attempt + 1}: {e}")

        # 5. Answer challenge & finalize order
        acme_client.answer_challenge(http_chall, response)
        finalized = acme_client.poll_and_finalize(order)
        fullchain_pem = finalized.fullchain_pem
        print("[ACME] Certificate issued by Let's Encrypt!")
    finally:
        if rule_arn:
            elbv2.delete_rule(RuleArn=rule_arn)
            print("[ALB] Cleaned up temporary ACME challenge rule")

    # Split leaf certificate and intermediate chain
    pem_parts = [
        p.strip() + "\n-----END CERTIFICATE-----\n"
        for p in fullchain_pem.split("-----END CERTIFICATE-----")
        if "-----BEGIN CERTIFICATE-----" in p
    ]
    leaf_cert = pem_parts[0].encode("utf-8")
    cert_chain = "".join(pem_parts[1:]).encode("utf-8")

    # 6. Import into AWS ACM (eu-north-1)
    acm_resp = acm.import_certificate(
        Certificate=leaf_cert,
        PrivateKey=domain_key_pem,
        CertificateChain=cert_chain,
    )
    cert_arn = acm_resp["CertificateArn"]
    state["acm_cert_arn"] = cert_arn
    save_state(state)
    print(f"[ACM] Imported SSL Certificate: {cert_arn}")

    # 7. Create or Update HTTPS (:443) Listener on ALB
    listeners = elbv2.describe_listeners(LoadBalancerArn=alb_arn)["Listeners"]
    https_listener = next((l for l in listeners if l["Port"] == 443), None)
    if https_listener:
        elbv2.modify_listener(
            ListenerArn=https_listener["ListenerArn"],
            Certificates=[{"CertificateArn": cert_arn}],
            DefaultActions=[{"Type": "forward", "TargetGroupArn": tg_arn}],
        )
        state["https_listener_arn"] = https_listener["ListenerArn"]
        print("[ALB] Updated existing HTTPS (:443) listener")
    else:
        created = elbv2.create_listener(
            LoadBalancerArn=alb_arn,
            Protocol="HTTPS",
            Port=443,
            SslPolicy="ELBSecurityPolicy-TLS13-1-2-2021-06",
            Certificates=[{"CertificateArn": cert_arn}],
            DefaultActions=[{"Type": "forward", "TargetGroupArn": tg_arn}],
        )["Listeners"][0]
        state["https_listener_arn"] = created["ListenerArn"]
        print(f"[ALB] Created HTTPS (:443) listener: {created['ListenerArn']}")

    # 8. Redirect HTTP (:80) -> HTTPS (:443)
    elbv2.modify_listener(
        ListenerArn=http_listener_arn,
        DefaultActions=[{
            "Type": "redirect",
            "RedirectConfig": {
                "Protocol": "HTTPS",
                "Port": "443",
                "Host": "#{host}",
                "Path": "/#{path}",
                "Query": "#{query}",
                "StatusCode": "HTTP_301",
            },
        }],
    )
    save_state(state)
    print("[ALB] Configured HTTP (:80) -> HTTPS (:443) automatic 301 redirect!")
    print(f"\n✅ HTTPS IS LIVE AT: https://{DOMAIN}")


if __name__ == "__main__":
    main()
