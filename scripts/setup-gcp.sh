#!/usr/bin/env bash
# Chạy MỘT LẦN trong Google Cloud Shell (https://shell.cloud.google.com) — không cần cài gì trên máy.
# Việc script làm:
#  1. Bật các API cần thiết (Functions, Cloud Run, Secret Manager, YouTube Data API, ...)
#  2. Tạo tài khoản dịch vụ "github-deployer" và cho GitHub Actions đăng nhập bằng
#     Workload Identity Federation (KHÔNG tạo file khoá, không có gì để lộ)
#  3. Tạo Firestore (nếu chưa có) ở Singapore
#  4. Hỏi YouTube API key và Gemini API key rồi lưu thẳng vào Secret Manager
#  5. Bật đăng nhập ẩn danh cho máy của mẹ
set -euo pipefail

PROJECT="${PROJECT:-ng-start-638a8}"
REPO="${REPO:-thanhnguyentien2-dotcom/youtube-mama}"
REGION="asia-southeast1"
SA_NAME="github-deployer"
SA="${SA_NAME}@${PROJECT}.iam.gserviceaccount.com"

say() { printf '\n\033[1;31m▶ %s\033[0m\n' "$*"; }

gcloud config set project "$PROJECT" >/dev/null
PN="$(gcloud projects describe "$PROJECT" --format='value(projectNumber)')"

say "Kiểm tra gói Blaze (cần có tài khoản thanh toán)"
if [ "$(gcloud billing projects describe "$PROJECT" --format='value(billingEnabled)' 2>/dev/null)" != "True" ]; then
  echo "Project $PROJECT chưa bật thanh toán (gói Blaze)."
  echo "Mở https://console.firebase.google.com/project/$PROJECT/usage/details để nâng cấp, rồi chạy lại lệnh này."
  exit 1
fi

say "Bật các API (mất 1-2 phút)"
gcloud services enable \
  cloudfunctions.googleapis.com run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com \
  eventarc.googleapis.com pubsub.googleapis.com secretmanager.googleapis.com firestore.googleapis.com \
  firebase.googleapis.com firebasehosting.googleapis.com firebaserules.googleapis.com identitytoolkit.googleapis.com \
  fcm.googleapis.com fcmregistrations.googleapis.com firebaseinstallations.googleapis.com
gcloud services enable youtube.googleapis.com iamcredentials.googleapis.com sts.googleapis.com \
  cloudresourcemanager.googleapis.com serviceusage.googleapis.com cloudbilling.googleapis.com

say "Tạo tài khoản dịch vụ cho GitHub Actions"
gcloud iam service-accounts describe "$SA" >/dev/null 2>&1 || \
  { gcloud iam service-accounts create "$SA_NAME" --display-name="GitHub Actions deploy (YouTube của Mẹ)"; sleep 30; }
for ROLE in roles/firebase.admin roles/cloudfunctions.admin roles/run.admin roles/iam.serviceAccountUser \
            roles/secretmanager.admin roles/serviceusage.serviceUsageAdmin roles/artifactregistry.admin \
            roles/cloudbuild.builds.editor roles/datastore.owner roles/firebasehosting.admin; do
  for TRY in 1 2 3 4 5; do
    gcloud projects add-iam-policy-binding "$PROJECT" --member="serviceAccount:$SA" --role="$ROLE" --condition=None -q >/dev/null && break
    [ "$TRY" = 5 ] && exit 1; echo "  chờ tài khoản dịch vụ có hiệu lực..."; sleep 15
  done
done

say "Cho phép repo GitHub $REPO đăng nhập (Workload Identity Federation, không dùng file khoá)"
gcloud iam workload-identity-pools describe github --location=global >/dev/null 2>&1 || \
  gcloud iam workload-identity-pools create github --location=global --display-name="GitHub Actions"
gcloud iam workload-identity-pools providers describe github --location=global --workload-identity-pool=github >/dev/null 2>&1 || \
  gcloud iam workload-identity-pools providers create-oidc github --location=global --workload-identity-pool=github \
    --display-name="GitHub" --issuer-uri="https://token.actions.githubusercontent.com" \
    --attribute-mapping="google.subject=assertion.sub,attribute.repository=assertion.repository" \
    --attribute-condition="assertion.repository=='${REPO}'"
gcloud iam service-accounts add-iam-policy-binding "$SA" --role=roles/iam.workloadIdentityUser \
  --member="principalSet://iam.googleapis.com/projects/${PN}/locations/global/workloadIdentityPools/github/attribute.repository/${REPO}" >/dev/null

say "Firestore"
if ! gcloud firestore databases describe --database='(default)' >/dev/null 2>&1; then
  gcloud firestore databases create --location="$REGION" --type=firestore-native
else
  echo "Đã có Firestore."
fi

say "Lưu key vào Secret Manager (gõ/dán key rồi Enter; key không hiện ra màn hình)"
for NAME in YOUTUBE_API_KEY GEMINI_API_KEY; do
  gcloud secrets describe "$NAME" >/dev/null 2>&1 || gcloud secrets create "$NAME" --replication-policy=automatic >/dev/null
  read -rsp "  $NAME (để trống = giữ nguyên, hoặc 'demo' nếu chưa có): " VAL </dev/tty; echo
  if [ -n "$VAL" ]; then
    printf '%s' "$VAL" | gcloud secrets versions add "$NAME" --data-file=- >/dev/null && echo "  ✓ đã lưu $NAME"
  elif [ -z "$(gcloud secrets versions list "$NAME" --filter='state=ENABLED' --format='value(name)' --limit=1)" ]; then
    printf 'demo' | gcloud secrets versions add "$NAME" --data-file=- >/dev/null && echo "  • $NAME = demo (dùng dữ liệu mẫu)"
  fi
  unset VAL
done

say "Bật đăng nhập ẩn danh (cho máy của mẹ)"
TOKEN="$(gcloud auth print-access-token)"
curl -fsS -X PATCH -H "Authorization: Bearer $TOKEN" -H "X-Goog-User-Project: $PROJECT" -H "Content-Type: application/json" \
  "https://identitytoolkit.googleapis.com/admin/v2/projects/$PROJECT/config?updateMask=signIn.anonymous.enabled" \
  -d '{"signIn":{"anonymous":{"enabled":true}}}' >/dev/null \
  && echo "✓ Đã bật" \
  || echo "Chưa bật được tự động. Vào Firebase Console → Authentication → Sign-in method → bật Anonymous."

say "XONG. Gửi cho Claude dòng dưới đây (không phải bí mật):"
echo "PROJECT_NUMBER=$PN"
