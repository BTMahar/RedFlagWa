@echo off
rem Downloads fresh state data and rebuilds the data for every page in the docs folder.
cd /d "%~dp0"
echo Installing or checking Python packages...
python -m pip install --quiet --disable-pip-version-check pandas openpyxl requests rapidfuzz gender-guesser
echo Downloading state data and running the checks. This can take 10 to 20 minutes.
python red_flags.py --fetch --data data || goto failed
echo Adding public records officers and agency websites...
python contract_extras.py || goto failed
echo Downloading Climate Commitment Act awards...
python cca.py || goto failed
echo.
echo Done. Open "docs\index.html" to see the results.
pause
exit /b

:failed
echo.
echo Something went wrong (see the messages above). The pages were not fully updated.
pause
