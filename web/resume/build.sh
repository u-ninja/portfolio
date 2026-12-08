#!/bin/sh
# Renders resume.html to the PDF the site serves. Needs Google Chrome. Both filenames get the same ATS-friendly file.
cd "$(dirname "$0")" || exit 1
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
"$CHROME" --headless --disable-gpu --no-pdf-header-footer --print-to-pdf="../public/Ullas_JS_Resume.pdf" "file://$PWD/resume.html" 2>/dev/null
cp ../public/Ullas_JS_Resume.pdf ../public/Ullas_JS_Resume_Print.pdf
