@echo off
rem Run by the daily scheduled task: checks the state's sites for new data and, if there is any,
rem downloads it and rebuilds the pages. No window to close. See data\auto_update.log for what happened.
cd /d "%~dp0"
python -m pip install --quiet --disable-pip-version-check pandas openpyxl requests rapidfuzz gender-guesser
python check_for_updates.py
