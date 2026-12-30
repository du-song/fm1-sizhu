# Build locally. No target connects to a device or publishes files.
.PHONY: all firmware docs headers simulator music installer pages test browser verify-music test-simulator
all: installer

.PHONY: check-engine
check-engine:
	python3 src/tools/sizhu_engine.py

firmware headers test: check-engine

firmware:
	sh src/build.sh --release "$$(python3 web/target.py --build)"

docs:
	python3 src/tools/sizhu_catalog.py
	python3 web/music/index.py
	python3 web/llm.py

headers:
	sh src/build.sh --headers-only --release "$$(python3 web/target.py --build)"

simulator: headers
	sh web/sim/build.sh
	python3 web/sound/compile.py

music: simulator
	sh web/music/compile.sh
	python3 web/music/render.py --verify

installer: simulator docs

# Use the same simulator for previews and live playback.
installer pages: music
	python3 web/build.py

# Run the checks after a build. Keep time-intensive browser tests separate.
test: test-simulator
	python3 web/test_releases.py
	python3 src/tests/sizhu_identity_test.py
	python3 src/tests/sizhu_engine_test.py
	sh src/tests/sizhu.sh
	sh src/tests/szp1_storage.sh
	sh src/tests/usb_stick.sh
	cd src && python3 tests/target_budget_test.py

test-simulator:
	node web/sim/test.cjs
	node web/sim/studio.cjs
	node web/sim/compare.cjs
	node web/score.cjs

browser:
	node web/test.cjs

verify-music: music

.PHONY: rfm1
rfm1: headers
	python3 src/rfm1/build.py
