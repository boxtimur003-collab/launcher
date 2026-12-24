/** Fixed Windows-only program; input is JSON over stdin, never shell interpolation. */
export const WINDOWS_CLEANUP_SCRIPT = String.raw`$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
Add-Type -TypeDefinition @'
using System;
using System.IO;
using System.Text;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;

public static class TimorOwnedUpdateFile {
  private const uint READ_ATTRIBUTES = 0x80;
  private const uint DELETE = 0x10000;
  private const uint FILE_SHARE_READ = 1;
  private const uint OPEN_EXISTING = 3;
  private const uint OPEN_REPARSE_POINT = 0x00200000;
  private const uint ATTR_DIRECTORY = 0x10;
  private const uint ATTR_REPARSE = 0x400;
  private const uint FILE_TYPE_DISK = 1;
  [StructLayout(LayoutKind.Sequential)] private struct FT { public uint low; public uint high; }
  [StructLayout(LayoutKind.Sequential)] private struct Info {
    public uint attrs; public FT created; public FT accessed; public FT written;
    public uint volume; public uint sizeHigh; public uint sizeLow; public uint links;
    public uint idHigh; public uint idLow;
  }
  // Windows FILE_ID_INFO uses a 64-bit volume serial and opaque 128-bit file ID.
  [StructLayout(LayoutKind.Sequential)] private struct FileIdentity { public ulong volume; public ulong low; public ulong high; }
  // FILE_DISPOSITION_INFO.DeleteFile is a BOOLEAN (one byte), not a Win32 BOOL.
  [StructLayout(LayoutKind.Sequential)] private struct Disposition { public byte deleteFile; }
  [DllImport("kernel32.dll", CharSet=CharSet.Unicode, ExactSpelling=true, SetLastError=true)]
  private static extern SafeFileHandle CreateFileW(string file, uint access, uint share, IntPtr security, uint creation, uint flags, IntPtr template);
  [DllImport("kernel32.dll", SetLastError=true)]
  [return: MarshalAs(UnmanagedType.Bool)]
  private static extern bool GetFileInformationByHandle(SafeFileHandle h, out Info i);
  [DllImport("kernel32.dll", SetLastError=true)]
  [return: MarshalAs(UnmanagedType.Bool)]
  private static extern bool GetFileInformationByHandleEx(SafeFileHandle h,int cls,out FileIdentity identity,uint size);
  [DllImport("kernel32.dll", SetLastError=true)]
  private static extern uint GetFileType(SafeFileHandle h);
  [DllImport("kernel32.dll", CharSet=CharSet.Unicode, ExactSpelling=true, SetLastError=true)]
  private static extern uint GetFinalPathNameByHandleW(SafeFileHandle h, StringBuilder name, uint size, uint flags);
  [DllImport("kernel32.dll", SetLastError=true)]
  [return: MarshalAs(UnmanagedType.Bool)]
  private static extern bool SetFileInformationByHandle(SafeFileHandle h, int cls, ref Disposition info, uint size);
  public sealed class Snapshot {
    public string path {get;set;}
    public string fingerprint {get;set;}
    public long size {get;set;}
  }
  private static bool ValidLocalPath(string p) {
    if(String.IsNullOrEmpty(p) || p.Length > 30000 || p.Length < 4 ||
      !Char.IsLetter(p[0]) || p[1] != ':' || p[2] != '\\' || p.Substring(2).Contains(":")) return false;
    return String.Equals(Path.GetFullPath(p),p,StringComparison.OrdinalIgnoreCase);
  }
  private static string FinalName(SafeFileHandle h) {
    StringBuilder sb = new StringBuilder(32768);
    uint n = GetFinalPathNameByHandleW(h,sb,(uint)sb.Capacity,0);
    if(n == 0 || n >= sb.Capacity) return null;
    string s = sb.ToString();
    if(s.StartsWith(@"\\?\UNC\",StringComparison.OrdinalIgnoreCase)) return null;
    if(s.StartsWith(@"\\?\",StringComparison.OrdinalIgnoreCase)) s=s.Substring(4);
    return s;
  }
  private static Snapshot ReadExact(SafeFileHandle h,string expected) {
    if(h.IsInvalid || GetFileType(h)!=FILE_TYPE_DISK) return null;
    Info i; if(!GetFileInformationByHandle(h,out i)) return null;
    if((i.attrs & (ATTR_DIRECTORY|ATTR_REPARSE)) != 0 || i.links != 1) return null;
    string final=FinalName(h);
    if(final==null || !ValidLocalPath(final) || !String.Equals(final,expected,StringComparison.OrdinalIgnoreCase)) return null;
    ulong sz=((ulong)i.sizeHigh<<32)|i.sizeLow;
    if(sz>4294967296UL) return null;
    // The volume and file index identify the actual opened file, not just its name.
    // Include creation, last write, size, attributes and link count to detect changes.
    FileIdentity actual;
    if(!GetFileInformationByHandleEx(h,18,out actual,(uint)Marshal.SizeOf(typeof(FileIdentity))) || (actual.low==0 && actual.high==0)) return null;
    string id=String.Join(":",new object[]{actual.volume,actual.low,actual.high,i.created.high,i.created.low,i.written.high,i.written.low,i.sizeHigh,i.sizeLow,i.attrs,i.links});
    return new Snapshot{path=final,fingerprint=id,size=(long)sz};
  }
  public static Snapshot Inspect(string expected) {
    try {
      if(!ValidLocalPath(expected)) return null;
      using(SafeFileHandle h=CreateFileW(expected,READ_ATTRIBUTES,FILE_SHARE_READ,IntPtr.Zero,OPEN_EXISTING,OPEN_REPARSE_POINT,IntPtr.Zero)) {
        return ReadExact(h,expected);
      }
    } catch {return null;}
  }
  public static bool Remove(string expected,string fingerprint) {
    try {
      if(!ValidLocalPath(expected) || String.IsNullOrEmpty(fingerprint)) return false;
      // Do not share write or delete. A racing path replacement cannot change
      // the identity of this open handle or redirect disposition to another file.
      using(SafeFileHandle h=CreateFileW(expected,READ_ATTRIBUTES|DELETE,FILE_SHARE_READ,IntPtr.Zero,OPEN_EXISTING,OPEN_REPARSE_POINT,IntPtr.Zero)) {
        Snapshot first=ReadExact(h,expected);
        if(first==null || !String.Equals(first.fingerprint,fingerprint,StringComparison.Ordinal)) return false;
        Snapshot check=ReadExact(h,expected);
        if(check==null || !String.Equals(check.fingerprint,fingerprint,StringComparison.Ordinal)) return false;
        Disposition mark=new Disposition{deleteFile=1};
        return SetFileInformationByHandle(h,4,ref mark,1);
      }
    } catch {return false;}
  }
}
'@
$req = ConvertFrom-Json ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String([Console]::In.ReadToEnd())))
$out = @()
if ($req.op -eq 'inspect') {
  foreach ($p in @($req.paths)) { $out += ,([TimorOwnedUpdateFile]::Inspect([string]$p)) }
} elseif ($req.op -eq 'remove') {
  foreach ($p in @($req.files)) { $out += ,([TimorOwnedUpdateFile]::Remove([string]$p.path,[string]$p.fingerprint)) }
} else { throw 'Unsupported internal cleanup request' }
ConvertTo-Json -InputObject $out -Compress -Depth 4
`;
