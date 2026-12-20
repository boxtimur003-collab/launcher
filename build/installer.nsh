; При обновлении со старого имени убираем прежние ярлыки TimorLauncher:
; новый установщик сам создаёт ярлыки Timor Launcher.
!macro customInstall
  Delete "$DESKTOP\TimorLauncher.lnk"
  Delete "$SMPROGRAMS\TimorLauncher.lnk"
  Delete "$DESKTOP\TimurCalls.lnk"
  Delete "$SMPROGRAMS\TimurCalls.lnk"
!macroend
