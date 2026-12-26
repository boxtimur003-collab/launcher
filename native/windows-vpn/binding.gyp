{
  'targets': [{
    'target_name': 'timor_vpn_trust',
    'conditions': [
      ['OS=="win" and target_arch=="x64"', {
        'sources': ['TrustBootstrap.cpp'],
        'defines': ['NAPI_VERSION=8'],
        'libraries': ['shell32.lib', 'ole32.lib', 'advapi32.lib', 'wintrust.lib', 'uuid.lib'],
        'msvs_settings': {'VCCLCompilerTool': {'ExceptionHandling': 1, 'AdditionalOptions': ['/std:c++17']}}
      }, {'type': 'none'}]
    ]
  }]
}
