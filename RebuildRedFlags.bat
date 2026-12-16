@echo off
rem Rebuilds the data for every page in the docs folder from the files already in the data folder.
rem No big downloads: use this after changing the scripts. For the monthly update with fresh
rem state data, use UpdateRedFlags.bat instead.
cd /d "%~dp0"
echo Checking Python packages...
python -m pip install --quiet --disable-pip-version-check pandas openpyxl requests rapidfuzz gender-guesser
echo Running the checks on the data you already have. This takes a few minutes.
python red_flags.py --data data || goto failed
echo Adding public records officers and agency websites...
python contract_extras.py || goto failed
echo Rebuilding Climate Commitment Act awards from the last download...
python cca.py --offline || goto failed
echo.
echo Done. Open "docs\index.html" to see the results.
pause
exit /b

:failed
echo.
echo Something went wrong (see the messages above). The pages were not fully updated.
pause
