#!/bin/sh
# 서버 다시 올리기: firebase 폴더에서 git pull 뒤 sh up.sh
cd "$(dirname "$0")" && npx -y firebase-tools@14 deploy --only functions --project shared-login-37a6f
