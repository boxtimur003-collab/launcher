; При обновлении со старого имени убираем прежние ярлыки TimorLauncher:
; новый установщик сам создаёт ярлыки TimurCalls.
!macro customInstall
  Delete "$DESKTOP\TimorLauncher.lnk"
  Delete "$SMPROGRAMS\TimorLauncher.lnk"
!macroend
