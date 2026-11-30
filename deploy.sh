set -e
H=(-H "Authorization: Bearer $RK" -H "Content-Type: application/json" -H "Accept: application/json")
NAME=${GITHUB_REPOSITORY#*/}
C=$(curl -s -o /tmp/o -w "%{http_code}" "${H[@]}" "https://api.render.com/v1/owners?limit=1")
if [ "$C" != "200" ]; then echo "RENDER AUTH ERROR $C: $(cat /tmp/o)"; exit 1; fi
OWNER=$(jq -r '.[0].owner.id' /tmp/o)
ENV=$(jq -n --arg a "$GK" --arg b "$GM" --arg c "$YT" --arg d "$GP" --arg e "$SP" '[{key:"GEMINI_KEY",value:$a},{key:"GEMINI_MODEL",value:$b},{key:"YEMOT_TOKEN",value:$c}] + (if $d=="" then [] else [{key:"GEMINI_PROMPT",value:$d}] end) + (if $e=="" then [] else [{key:"STT_PROMPT",value:$e}] end)')
L=$(curl -s "${H[@]}" "https://api.render.com/v1/services?name=$NAME&limit=1")
SVC=$(echo "$L" | jq -r 'if type=="array" then (.[0].service.id // empty) else empty end')
if [ -n "$SVC" ]; then
  curl -s -X PUT "${H[@]}" "https://api.render.com/v1/services/$SVC/env-vars" -d "$ENV" >/dev/null
  curl -s -X POST "${H[@]}" "https://api.render.com/v1/services/$SVC/deploys" -d '{}' >/dev/null
  URL=$(curl -s "${H[@]}" "https://api.render.com/v1/services/$SVC" | jq -r '.serviceDetails.url // empty')
  if [ -z "$URL" ]; then echo "RENDER: no url for existing service $SVC"; exit 1; fi
else
  BODY=$(jq -n --arg n "$NAME" --arg o "$OWNER" --arg r "https://github.com/$GITHUB_REPOSITORY" --argjson e "$ENV" '{type:"web_service",name:$n,ownerId:$o,repo:$r,branch:"main",autoDeploy:"yes",envVars:$e,serviceDetails:{runtime:"node",plan:"free",region:"frankfurt",envSpecificDetails:{buildCommand:"npm install",startCommand:"node server.js"}}}')
  R=$(curl -s -X POST "${H[@]}" https://api.render.com/v1/services -d "$BODY")
  URL=$(echo "$R" | jq -r '.service.serviceDetails.url // empty')
  if [ -z "$URL" ]; then echo "RENDER CREATE ERROR: $R"; exit 1; fi
fi
echo "$URL" > url.txt
git config user.name bot; git config user.email bot@users.noreply.github.com
git add url.txt; git commit -m url || true; git push
