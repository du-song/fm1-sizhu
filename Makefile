# Build locally. No target connects to a device or publishes files.
.PHONY: all firmware docs simulator installer pages test browser verify-music test-simulator
all: installer

# The two variants share src/build, so compile them in order, SZ41 last.
firmware:
	cd src && ./build.sh --release 1.8.5-sz40
	cd src && ./build.sh --release 1.8.5-sz41

docs:
	python3 src/tools/sizhu_catalog.py
	python3 web/music/index.py

simulator:
	sh src/build.sh --headers-only
	sh web/sim/build.sh

installer: simulator docs
	python3 web/build.py

# Reuse the built simulator and fetch the verified GitHub releases.
pages:
	python3 web/build.py

# Run the checks after a build. Keep time-intensive browser tests separate.
test: test-simulator
	python3 src/tests/sizhu_identity_test.py
	sh src/tests/sizhu.sh
	sh src/tests/szp1_storage.sh
	cd src && python3 tests/target_budget_test.py

test-simulator:
	node web/sim/test.cjs
	node web/sim/compare.cjs

browser:
	node web/test.cjs

verify-music:
	sh web/music/compile.sh
	python3 web/music/render.py --verify
