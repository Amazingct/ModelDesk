on run argv
    set modelPath to item 1 of argv
    tell application id "com.creality.crealityprint" to activate
    tell application "System Events"
        tell process "Creality_Print"
            click menu item "Model File" of menu "Import" of menu item "Import" of menu "File" of menu bar item "File" of menu bar 1
            repeat 30 times
                if exists window "OpenFile" then exit repeat
                delay 0.1
            end repeat
            if not (exists window "OpenFile") then error "Creality Print did not open its import dialog"
            keystroke "g" using {command down, shift down}
            repeat 20 times
                if exists sheet 1 of window "OpenFile" then exit repeat
                delay 0.1
            end repeat
            if not (exists sheet 1 of window "OpenFile") then error "Go to Folder did not open"
            set value of text field 1 of sheet 1 of window "OpenFile" to modelPath
            key code 36
            repeat 20 times
                if not (exists sheet 1 of window "OpenFile") then exit repeat
                delay 0.1
            end repeat
            delay 0.8
            click button "Open" of splitter group 1 of window "OpenFile"
            repeat 50 times
                if not (exists window "OpenFile") then exit repeat
                delay 0.1
            end repeat
            if exists window "OpenFile" then error "Creality Print did not accept the model file"
        end tell
    end tell
    return "Imported"
end run
