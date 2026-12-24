/** Reviewed upstream archive metadata as of 2026-12-24. No downloader or installer. */
export const CORE_VERSION='1.14.11';
export const CORE_RELEASE='https://github.com/SagerNet/sing-box/releases/tag/v1.14.11';
export const CORE_LICENSE='GPL-3.0-or-later';
export const CORE_ARCHIVES={
  linuxX64:{
    name:'sing-box-1.14.11-linux-amd64.tar.gz',
    sha256:'4ee312005becc6cdb9315508f42238d2908eac62cde895d2000aa278ec7feeec',
    executableSha256:'3e061edbe5b44c1d6fcaa56858ed68bd3dec500151c2d183f7788dbc130b04a5',
  },
  windowsX64:{
    name:'sing-box-1.14.11-windows-amd64.zip',
    sha256:'8cccfc8e6c8f1fe5c52095f62140b86c0b507a94b94010db4281b7dec7c27405',
    executableSha256:'221a7ecb4e3caa723f77976ed4e085d625f54d776d1425492aeef4a90cb814d6',
    librarySha256:'605af9efeb8daeab3926f6c3f34e0f075edf31645e2952be2e2a5dca13a97fc2',
    peMachine:0x8664,
    authenticodeTable:false,
  },
  windowsArm64:{
    name:'sing-box-1.14.11-windows-arm64.zip',
    sha256:'a5f7c429fd35d258310f47ecd5a2ba94e1758dd41ae7ef2608072389010c3312',
    executableSha256:'12dac4b1eab31b4220b278d6bee306fa2103ef5d25bb5059cf7f9e5af197d957',
    librarySha256:'166e17e0bbc5ae7c86e83628caf8157d02d88cc5009d9a25f41ea8331792a328',
    peMachine:0xaa64,
    authenticodeTable:false,
  },
} as const;
/** Intentionally unavailable; never expose or invoke any interactive Windows connection. */
export const WINDOWS_CORE_ENABLED=false;
export const WINDOWS_CORE_RELATIVE_INSTALL='TimorVpnCore\\1.14.11';
