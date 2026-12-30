#!/bin/sh
# Tests the hooks in throwaway repositories: sh .githooks/test.sh
# Everything that looks private here is invented, and put together only while the test runs.
set -u

hooks=$(cd "$(dirname "$0")" && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
unset GITHUB_ACTIONS GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE
HOME=$tmp/home XDG_CONFIG_HOME=$tmp/home/.config GIT_CONFIG_GLOBAL=$tmp/home/gitconfig GIT_CONFIG_NOSYSTEM=1
export HOME XDG_CONFIG_HOME GIT_CONFIG_GLOBAL GIT_CONFIG_NOSYSTEM
mkdir -p "$HOME"
git config --global user.name Test
git config --global user.email 1+test@users.noreply.github.com
git config --global init.defaultBranch main
git config --global advice.detachedHead false
# settings that change what git prints
git config --global color.ui always
git config --global diff.noprefix true
git config --global diff.renames copies
git config --global log.showSignature true

good=0 bad=0 out=$tmp/out
ok() { good=$((good + 1)); }
fail() { bad=$((bad + 1)); echo "FAILED: $1"; sed 's/^/    /' "$out"; }

# a fresh clone with one harmless commit on the remote
fresh() {
	cd "$tmp" && rm -rf remote.git work
	git init -q --bare remote.git
	git init -q work && cd work || exit 1
	git remote add origin "$tmp/remote.git"
	mkdir -p .githooks && cp "$hooks"/pre-push "$hooks"/commit-msg "$hooks"/install.sh .githooks/
	echo '# nothing' > .githooks/private-data-allow.txt
	echo hello > readme.md
	git add -A && git commit -qm "chore: start"
	git push -q origin main 2>"$out" || fail "first push"
	sh .githooks/install.sh >"$out" 2>&1 || fail "install"
}
commit() { git add -A && git commit -q --no-verify -m "${1:-chore: change}"; }
push() { git push -q origin "${1:-HEAD}" >"$out" 2>&1; }

# stops <name> <kind it must report>: the push of what is committed must fail
stops() {
	if push "${3:-HEAD}"; then fail "went through: $1"
	elif ! grep -q "$2" "$out"; then fail "stopped for another reason: $1"
	else ok; fi
}
passes() { if push "${2:-HEAD}"; then ok; else fail "was stopped: $1"; fi; }
undo() { git reset -q --hard origin/main && git clean -qfd; }

line_stops() { printf '%s\n' "$2" > "${3:-file.txt}"; commit; stops "$2" "$1"; undo; }
line_passes() { printf '%s\n' "$1" > "${2:-file.txt}"; commit; passes "$1"; git push -q --no-verify -f origin main~1:main 2>/dev/null; git fetch -q; git reset -q --hard HEAD~1; }

a40=$(printf 'aB3d%.0s' 1 2 3 4 5 6 7 8 9 10)
at=@

fresh

# --- keys and passwords
line_stops 'private key' "-----BEGIN OPENSSH PRIVATE"" KEY-----"
line_stops 'private key' "-----BEGIN PRIVATE"" KEY-----"
line_stops 'GitHub token' "x = gh""p_$a40"
line_stops 'GitHub token' "github""_pat_$a40$a40"
line_stops 'Anthropic key' "sk-""ant-api03-$a40"
line_stops 'OpenAI key' "sk-""proj-$a40"
line_stops 'AWS key' "AK""IAQ7T4KLMN2PRSUVW8"
line_stops 'Google key' "AI""zaSy$(printf %s "$a40" | cut -c1-33)"
line_stops 'Slack token' "xo""xb-1234567890-$a40"
line_stops 'Hugging Face token' "h""f_$a40"
line_stops 'JWT' "ey""J$a40.ey""J$a40.$a40"
line_stops 'password in an address' "postgres://admin:t0psecret9$at""db.host.example/x"
line_stops 'GitLab token' "gl""pat-$a40"
line_stops 'Discord webhook' "https://discord.com/api/web""hooks/1234567890/$a40"
line_stops 'Telegram token' "123456789:A""A$(printf %s "$a40" | cut -c1-33)"
line_stops 'npm token' "np""m_$(printf %s "$a40" | cut -c1-36)"
line_stops 'PyPI token' "pyp""i-AgE$a40$a40"
line_stops 'Stripe key' "s""k_live_$a40"
line_stops 'SendGrid key' "S""G.$(printf %s "$a40" | cut -c1-22).$a40"
line_stops 'GitHub token' "\"log\\ngh""p_$a40\""
v=q8Zr4Lw1Xt7Bn2Vk
aws="wJ4lrXUt/7MDENGbPxRfi+CY9qLm2Zt5""vB8nK3sH"
for text in \
	"const api_key = \"$v\";" "  clientSecret: '$v'," "DB_PASSWORD=$v" "{\"password\": \"Som""mer2026!\"}" \
	"const API_KEY: &str = \"$v\";" "let password: string = \"$v\"" "config[\"password\"] = \"$v\"" "define('DB_PASSWORD', '$v');" \
	"SECRET_KEY=$v" "JWT_SECRET_KEY: $v" "ENCRYPTION_KEY=$v" "SMTP_PASS=$v" "db_pass = \"$v\"" "secret = \"$aws\"" "AWS_SECRET_ACCESS_KEY=$aws" \
	"SECRET_KEY=$v""Pq9sTuVw==" "a;AccountKey=$v$v$v==" "Private""Key = $v$v""abcdEfgh123=" "VAULT_TOKEN=hvs.$v$v" "tok""en: \"MTE4$v.GabCdE.$v$v\"" \
	"  - \"POSTGRES_PASSWORD=$v\"" "ENV DB_PASSWORD=$v" "run --password=$v --x" "Authorization: Bearer $v$v" "<password>$v</password>" \
	"\"{\\\"password\\\":\\\"$v\\\"}\"" "AccountName=a;AccountKey=$v$v;" "password: \"Pa""\$sword2026!\"" "//registry.npmjs.org/:_authToken=$v"; do
	line_stops 'password or key' "$text"
done
line_passes 'const password = "your-password-here";'
line_passes 'password = process.env.DB_PASSWORD'
line_passes 'TOKEN: ${{ secrets.TOKEN_2 }}'
line_passes 'const token = await readToken(file2);'
line_passes 'token: "tokenizer.ggml.tokens"'
line_passes 'https://user:password@host.example/'
line_passes 'tokenizer = "llama-3.2-1B", "tokenizer_class": "Qwen2Tokenizer", tokens_per_s = "a1b2c3d4e5"'
line_passes 'tokenUrl: "https://login.example/oauth2/token", secretName: "db-creds-v2-abc", password: "Passwort?"'
line_passes "Buffer.from(password, 'base64'); get(token, 'utf8x1')"
line_passes 'POSTGRES_HOST_AUTH_METHOD=scram-sha-256, data-auth-provider="google-oauth2", tokenAddress = "0x6B17A9c2d4e5"'
line_passes 'per_token = experts.0 as f64 * num("used"); --password-store="kwallet5"'
line_passes 'class="sk-ComponentButton-primary-large-Label1-xyz-Outer2"'
line_passes 'if (token == other.token2) return keyboard2key[token]; auth_version = 2; let secret = settings.secret2;'
line_passes 'password_field = "user_password_2"; passed = "12ab34cd56ef"; compass: "n0rth-w3st-12"'
line_passes 'integrity: "sha512-q8Zr4Lw1Xt7Bn2Vkq8Zr4Lw1Xt7Bn2Vk=="'

# --- people
line_stops 'email address' "write to erika.muster$at""firma.ch please"
line_stops 'email address' "erika$at""mail.firma.co.uk"
line_stops 'email address' "erika$at""firma.rs"
line_stops 'email address' "erika$at""gmail.com(work)"
line_stops 'email address' "erika$at""gmail.com_old"
line_stops 'email address' "erika$at""müller.de"
line_passes 'foo@1.0.0-alpha.beta, logo@2x.dark.png'
line_passes 'you@example.com, x@users.noreply.github.com, noreply@firma.ch, a@b.example, git@github.com:a/b'
line_passes 'uses: actions/checkout@v7, npm i left-pad@1.3.0, icon@2x.png, getty@tty1.service, q@k.transpose(1)'
line_stops 'home folder' "path /ho""me/erika/projects"
line_stops 'home folder' "path /Us""ers/erika/projects"
line_stops 'home folder' "path C:\\Us""ers\\Erika\\Desktop"
line_stops 'home folder' "path C:\\\\Us""ers\\\\Erika\\\\Desktop"
line_stops 'home folder' "file:///ho""me/erika/x"
line_stops 'home folder' "gcc -I/ho""me/erika/include"
line_stops 'home folder' "/var/ho""me/erika and /c/Us""ers/erika"
line_stops 'home folder' "cd /c/Us""ers/erika/x"
line_stops 'home folder' "/ho""me/jürg/x"
line_stops 'home folder' "/ho""me/ünal/x"
line_passes '<Link to="/home/products"> import x from "@/home/widgets/Button"'
line_passes 'href="/home/dashboard" router.push("/home/settings")'
line_passes '/home/user/x /home/x/y /home/runner/work /Users/<name>/x C:\Users\you\x https://site.example/home/products $HOME/x ~/home/x'
line_stops 'phone number' "call +41 ""79 234 56 78"
line_stops 'phone number' "call +49""15123456789"
line_stops 'phone number' "call 079 ""234 56 78"
for number in "+49 151 ""23456789" "+41 79 ""2345678" "+49 30 ""1234567" "07923""45678" "(079) 234 ""56 78" "004179""2345678" "0041 79 ""234 56 78" \
	"+3584""01234567" "+97150""1234567" "+420 601 ""234 567" "+1 (212) 867""-5309" "+41 (0)79 ""234 56 78" "+44.20.""7946.0958" "+41 79 ""234 56 78 (24h" "+41 79 ""234 56 78 2nd" "+49 30 ""1234567 10115 Berlin" "+49 151 ""23456789 80331 Muenchen" \
	"079 ""2345678" "079/""2345678" "044 ""2345678" "04423""45678"; do
	line_stops 'phone number' "call $number now"
done
line_passes '0010 2030 4050 and 0041 4243 4445 and [+10 -20 -30 -40 -50] and +1.23456789 and +123456'
line_passes 'lat +47.3769 8.5417 and +20.5 30.25 40.125 and @@ -1000,20 +1000,25 @@'
line_passes 'M12.5+41.2 79.5-3.2 0.0792345678 id 20792345678'
line_passes '+1 555 010 9999, 2026-12-30 11:54:52, 192.168.100.200, 1.234.567, +12 -34, 0x79, 100 000 000'
line_stops 'IBAN' "CH93 0076"" 2011 6238 5295 7"
line_stops 'IBAN' "DE89370400""440532013000"
line_stops 'IBAN' "de89370400""440532013000"
line_stops 'IBAN' "CH93-0076""-2011-6238-5295-7"
line_stops 'IBAN' "DE89 3704"" 0044 0532"" 0130 00 Commerz Bank Berlin"
line_passes 'de12 3456 789a bcde f012 3456 789a bcde and BE71 0961 2345 6760 KBC Bank Brussel'
line_passes 'CH12 3456 7890 1234 5678 9 and DE00000000000000000000'
line_stops 'card number' "5500 0055"" 5555 5559"
line_passes '4242 4242 4242 4242 and 1234 5678 9012 3456 and 0.4539148803436467'
line_stops 'Swiss social security number' "756.9217"".0769.85"
line_stops 'Swiss social security number' "756-9217""-0769-85"
line_stops 'location' "<exif:GPSLat""itude>47,22.6N</exif:GPSLatitude>" photo.xmp
line_passes '756.1234.5678.97'

# --- files
for name in .env .env.local id_ed25519 server.key cert.p12 vault.kdbx chats.sqlite contacts.vcf page.har .netrc .bash_history prod.env id_rsa.bak db_dump.sql; do
	echo x > "$name"; git add -f "$name"; git commit -qm "chore: file"; stops "$name" 'risky file'; undo
done
line_passes 'NAME=' .env.example
line_passes 'x' environment.md
mkdir .aws; echo x > .aws/credentials; commit; stops ".aws/credentials" 'risky file'; undo
echo x > "erika.muster$at""firma.ch.key"; commit; stops "address in the name of a risky file" 'risky file'
grep -q 'erika.muster' "$out" && fail "prints the private text in a path" || ok
undo
echo x > "CH93 0076"" 2011 6238 5295 7.txt"; commit; stops "account in a file name" 'IBAN'; grep -q '0076 2011' "$out" && fail "prints the account in a path" || ok
undo
echo x > "gh""p_$a40.txt"; commit; stops "key in a file name" 'GitHub token'; undo
printf 'x' > "erika.muster$at""firma.ch.txt"; commit; stops "address in a file name" 'email address'; undo
mkdir -p "ä ö"; echo "erika$at""firma.ch" > "ä ö/b c.txt"; commit; stops "path with spaces and umlauts" 'ä ö/b c.txt:1'; undo

# --- where it hides
echo "erika$at""firma.ch" > a.txt; commit; rm a.txt; commit; stops "added and removed again" 'email address'; undo
echo hello2 > readme.md; commit "fix: thank erika$at""firma.ch"; stops "commit message" 'commit message'; undo
echo hello2 > readme.md; git add -A; git -c user.email="erika$at""firma.ch" commit -qm "fix: x"; stops "commit author" 'commit author'; undo
echo hello2 > readme.md; git add -A; GIT_COMMITTER_EMAIL="erika$at""firma.ch" git commit -qm "fix: x"; stops "commit committer" 'commit committer'
git config private-data.publicEmail "Erika$at""firma.ch"; passes "address that is public on purpose"; git config --unset private-data.publicEmail
undo
echo 2 > n.txt; git add -A; git -c user.name="erika$at""firma.ch" commit -qm "fix: x"; stops "address as a name" 'commit author'; undo
echo 2 > n.txt; git add -A; git -c user.email="erika$at""Erikas-MacBook.local" commit -qm "fix: x"; stops "name of the computer as address" 'commit author'; undo
echo 2 > n.txt; commit "$(printf 'fix: x\n\nReviewed-by: sk-''ant-api03-%s <noreply@example.com>' "$a40")"; stops "key in a trailer" 'Anthropic key'; undo
fresh
git -c user.email="erika$at""firma.ch" tag -a v1 -m "one"; stops "tag author" 'tag author' v1; git tag -d v1 >/dev/null
git tag -a v1 -m "call +41 ""79 234 56 78"; stops "tag message" 'tag message' v1; git tag -d v1 >/dev/null
git tag -a v1 -m "one"; passes "harmless tag" v1
printf 'a\0b /ho''me/erika/model\0' > data.bin; commit; stops "inside a binary file" 'home folder'; undo
printf '\177ELF\001\002\003\004\005\006name\0sk-''ant-api03-%s\0' "$a40" > data.bin; commit; stops "key between zero bytes" 'Anthropic key'; undo
printf '\177ELF\001\002\003\004\005\006panicked\0/ho''me/erika/src\0' > data.bin; commit; stops "path between zero bytes" 'home folder'; undo
perl -e 'print "name", "\0" x 60, "/ho", "me/erika/src", "\0" x 60' > pad.dat; commit; stops "path between many zero bytes" 'home folder'; undo
printf 'one\0two\nerika%sfirma.ch\n' "$at" > z.txt; commit; stops "text with one zero byte" 'email address'; undo
printf 'SQLite format 3\0\001\002\003\004\005\006\007' > z.dat; commit; stops "database under another name" 'database'; undo
printf '\001\002\003\004\0+47.3769+008.5417/\0' > v.mov; commit; stops "video with a location" 'with its location'; undo
echo '*.txt diff' > .gitattributes; printf 'mail erika%sfirma.ch and more text\n' "$at" | iconv -t UTF-16LE > u.txt; commit; stops "UTF-16 that git shows as text" 'email address'; undo
printf 'one\rerika%sfirma.ch\rtwo' "$at" > c.txt; commit; stops "old Mac line ends" 'email address'; undo
printf 'a\0b g\0h\0p\0_\0%s' "$(printf %s "$a40" | perl -pe 's/(.)/$1\x01/g')" | tr '\001' '\000' > data.bin; commit; stops "two bytes per letter" 'GitHub token'; undo
printf '\377\376' > u.txt; printf 'mail erika%sfirma.ch\n' "$at" | iconv -t UTF-16LE >> u.txt; commit; stops "UTF-16 text" 'email address'; undo
echo '*.json -diff' > .gitattributes; echo "erika$at""firma.ch" > x.json; commit; stops "hidden by .gitattributes" 'x.json:1'; undo
printf 'one\r\nerika%sfirma.ch\r\n' "$at" > w.txt; commit; stops "Windows line ends" 'w.txt:2'; undo
printf '++ b/fake\n@@ -1 +1 @@\ndiff --git a/x b/x\nerika%sfirma.ch' "$at" > d.txt; commit; stops "text that looks like a diff" 'd.txt:4'; undo
git checkout -q -b "erika$at""firma.ch"; echo 1 > b.txt; commit; stops "name of the branch" 'name of the branch'; git checkout -q main; undo
# a merge that adds a line which no side had
git checkout -q -b side; echo side > s.txt; commit; git checkout -q main; echo main > m.txt; commit
git merge -q --no-commit side >/dev/null 2>&1; echo "erika$at""firma.ch" >> s.txt; git add -A; git commit -qm "Merge branch 'side'"
stops "added while merging" 's.txt:2'; undo; git branch -qD side
echo "erika$at""firma.ch" > r.txt; commit; git replace -f HEAD origin/main; stops "covered by a replaced object" 'r.txt:1' HEAD:refs/heads/new; git replace -d "$(git replace -l)" >/dev/null; undo

# --- a photo with a location: TIFF header, one tag GPS at 26, there latitude and longitude
photo() {
	printf '\377\330\377\341\000\100Exif\000\000MM\000\052\000\000\000\010\000\001\210\045\000\004\000\000\000\001\000\000\000\032\000\000\000\000'
	printf '\000\002\000\002\000\005\000\000\000\003\000\000\000\100\000%b\000\005\000\000\000\003\000\000\000\100\000\000\000\000' "$1"
}
photo '\0004' > p.jpg; commit; stops "photo with a location" 'photo or video with its location'; undo
photo '\0007' > p.jpg; commit; passes "photo without a location"
grep -q 'cannot see what is in pictures' "$out" && ok || fail "no hint about pictures"

# --- the private list
words=$XDG_CONFIG_HOME/bloodapps/private-words.txt
[ -e "$words" ] && ok || fail "install did not create the list"
printf '# comment\nMüsterli\nLange Gasse\n' > "$words"
fresh
line_stops 'private list' 'by ERIKA MÜSTERLI'
line_stops 'private list' 'at lange_gasse 5'
line_passes 'Langegasser and Müsterlix'
echo x > "Lange-Gasse.txt"; commit; stops "word in a file name" 'private list'; undo
line_stops 'private list' "$(printf 'by Mu\314\210sterli')"
line_stops 'private list' "$(printf 'M\303\274sterli \377')"
echo x > "$(printf 'Mu\314\210sterli.txt')"; commit; push; grep -q 'sterli' "$out" && fail "prints a word with a separate accent" || ok
undo
echo x > "Lange-Gasse.txt"; commit; push; grep -q 'Lange-Gasse' "$out" && fail "prints the private word in a path" || ok
undo
printf 'M\0\374\0' > "$words"; echo 1 > a.txt; commit; stops "list in UTF-16" 'saved as UTF-8'; undo
rm "$words"; mkdir "$words"; echo 1 > a.txt; commit; stops "list that is a folder" 'is not a file'; undo; rmdir "$words"
: > "$words"; echo 1 > a.txt; commit; passes "empty list"; grep -q 'names are not checked' "$out" && ok || fail "no hint about the empty list"
fresh
printf 'Müsterli\nLange Gasse\n' > "$words"
grep -qi 'gasse 5' "$out" && fail "prints the private word" || ok

# --- output, exceptions, errors
echo "erika.muster$at""firma.ch" > a.txt; commit; push; grep -q 'erika.muster' "$out" && fail "prints the private text" || ok
echo '^a\.txt: erika\.muster' > .githooks/private-data-allow.txt; commit; passes "exception in the same push"
echo '(' > .githooks/private-data-allow.txt; commit; stops "broken exception" 'does not understand'; undo
echo "erika$at""firma.ch" >> a.txt; commit; stops "exception is not too wide" 'a.txt:2'; undo
git push -q origin HEAD:old 2>/dev/null; git push -q origin :old >"$out" 2>&1 && ok || fail "cannot delete a branch"
echo "new line" >> a.txt; commit; passes "old lines are not reported again"
git remote set-url origin "$tmp/second.git"; git init -q --bare "$tmp/second.git"
echo "erika$at""firma.ch" > h.txt; commit; git update-ref refs/remotes/origin/main HEAD; stops "old copy of the other side" 'h.txt:1'; git remote set-url origin "$tmp/remote.git"; git fetch -q origin; undo
echo "erika$at""firma.ch" > h.txt; commit "chore: 0 is fine"; stops "expression with spaces" 'h.txt:1' 'HEAD^{/chore: 0 is fine}:refs/heads/spaces'
(cd .githooks && ./pre-push --all) >"$out" 2>&1 && fail "--all in a subfolder misses files above" || ok
undo
echo | sh .githooks/pre-push origin x >"$out" 2>&1 && ok || fail "stops an empty list from another hook"
sh .githooks/pre-push origin x </dev/null >"$out" 2>&1; grep -q 'nothing to push' "$out" && ok || fail "no hint about missing input"
(PATH=$tmp/bin; mkdir -p "$tmp/bin"; /bin/ln -sf "$(command -v sh)" "$tmp/bin/sh"; /bin/sh .githooks/pre-push origin x </dev/null) >"$out" 2>&1 && fail "goes through without Perl" || ok
echo x | .githooks/pre-push origin x >"$out" 2>&1 && fail "goes through with input it does not understand" || ok
git clone -q --no-checkout "$tmp/remote.git" "$tmp/other" 2>/dev/null
echo "refs/heads/x 1111111111111111111111111111111111111111 refs/heads/x 0000000000000000000000000000000000000000" | .githooks/pre-push origin x >"$out" 2>&1 && fail "goes through when a commit is missing" || ok

# --- GitHub Actions
fresh
echo 1 > f.txt; git add -A; git -c user.email="erika$at""firma.ch" commit -qm "fix: x"
GITHUB_ACTIONS=1 .githooks/pre-push --range origin/main HEAD >"$out" 2>&1 && grep -q '::warning' "$out" && ok || fail "author address must only be a warning there"
echo "erika$at""firma.ch" > f.txt; commit
GITHUB_ACTIONS=1 .githooks/pre-push --range origin/main HEAD >"$out" 2>&1 && fail "CI does not stop" || { grep -q '::error' "$out" && ok || fail "CI has no error"; }
.githooks/pre-push --all >"$out" 2>&1 && fail "--all misses it" || ok

GITHUB_ACTIONS=1 .githooks/pre-push --range 0000000000000000000000000000000000000000 HEAD >"$out" 2>&1 && fail "CI without a base does not check everything" || ok
echo x > '::stop-commands::x.key'; commit; GITHUB_ACTIONS=1 .githooks/pre-push --range HEAD~1 HEAD 2>&1 | grep -q '^ *::stop' && fail "a file name can give orders to GitHub Actions" || ok

# --- many findings
perl -e 'print "erika$_\@firma.ch,x\n" for 1 .. 8000' > many.csv; commit; start=$(date +%s); stops "many findings" 'and 79[0-9][0-9] more'
[ $(($(date +%s) - start)) -lt 30 ] && ok || fail "many findings take too long"
undo

# --- long lines must not stall it
for piece in a key sk- eyJ a@ /home/ 0 '+41 ' 'pass=' 'token' 'a.' '://a:' 'M ' '-----BEGIN ' 'GB12'; do
	perl -e 'print $ARGV[0] x (300000 / length $ARGV[0]), " key @ home 00"' -- "$piece" > long.txt; commit "chore: long"
done
start=$(date +%s); push; end=$(date +%s)
[ $((end - start)) -lt 60 ] && ok || fail "long lines take $((end - start)) seconds"

# --- the first push of a whole repository
fresh; rm -rf "$tmp/remote.git"; git init -q --bare "$tmp/remote.git"; git update-ref -d refs/remotes/origin/main
echo "erika$at""firma.ch" > f.txt; commit; rm f.txt; commit; stops "first push" 'f.txt:1'

# --- commit messages
fresh
message() { printf '%s\n' "$1" > "$tmp/m"; .githooks/commit-msg "$tmp/m" >"$out" 2>&1; }
for m in 'feat: add a window' 'fix(app)!: drop the old port' 'chore: x' "Merge branch 'a'" 'Revert "feat: x"' 'fixup! feat: x' 'docs: explain etc...'; do
	if message "$m"; then ok; else fail "message refused: $m"; fi
done
for m in 'Add a window' 'feat add' 'feat:add' 'feature: add' 'Feat: add' 'feat(): add' 'fix: end.' 'feat: ' 'Merge anything' "feat: $a40$a40"; do
	if message "$m"; then fail "message accepted: $m"; else ok; fi
done
printf '# comment\n\nfeat: x\n\nmore text.\n' > "$tmp/m"; .githooks/commit-msg "$tmp/m" >"$out" 2>&1 && ok || fail "comment before the message"
.githooks/commit-msg --title 'feat: x' >"$out" 2>&1 && ok || fail "title"
.githooks/commit-msg --title '#12 add x' >"$out" 2>&1 && fail "title that looks like a comment" || ok
echo 2 > g.txt; git add -A; git commit -qm "Nope" >"$out" 2>&1 && fail "git commit accepts it" || ok

# --- installing
fresh; echo '#!/bin/sh' > .git/hooks/pre-push; sh .githooks/install.sh >"$out" 2>&1 && fail "replaces another hook" || ok

echo "$good passed, $bad failed"
[ "$bad" -eq 0 ]
