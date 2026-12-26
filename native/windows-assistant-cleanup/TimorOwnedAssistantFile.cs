// AI-only variant derived from reviewed TimorOwnedUpdateFile.cs
// SHA256 0ee007d259533403674877ef3c8c995bd7bafe35997f0a8ae69f585dfcfe8913.
// This type has no arbitrary inspect/remove entrypoint. A single native operation
// consumes an existing captured root + staging-file identity and validates them
// on opened handles. No recursive cleanup, shell, elevation or file contents.
using System;
using System.IO;
using System.Text;
using System.Globalization;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;

public static class TimorOwnedAssistantFile {
  const uint READ_ATTRIBUTES=0x80, DELETE=0x10000, SHARE_READ=1, OPEN_EXISTING=3;
  const uint OPEN_REPARSE_POINT=0x00200000, BACKUP_SEMANTICS=0x02000000;
  const uint ATTR_DIRECTORY=0x10, ATTR_REPARSE=0x400, FILE_TYPE_DISK=1;
  const long WIN_EPOCH=116444736000000000L;
  const ulong MAX_BYTES=734003200UL;
  [StructLayout(LayoutKind.Sequential)] struct FT {public uint low,high;}
  [StructLayout(LayoutKind.Sequential)] struct Info {
    public uint attrs;public FT created,accessed,written;public uint volume,sizeHigh,sizeLow,links,idHigh,idLow;
  }
  [StructLayout(LayoutKind.Sequential)] struct FileIdentity {public ulong volume,low,high;}
  [StructLayout(LayoutKind.Sequential)] struct Basic {public long created,accessed,written,changed;public uint attrs;}
  [StructLayout(LayoutKind.Sequential)] struct Disposition {public byte deleteFile;}
  [DllImport("kernel32.dll",CharSet=CharSet.Unicode,ExactSpelling=true,SetLastError=true)]
  static extern SafeFileHandle CreateFileW(string file,uint access,uint share,IntPtr security,uint creation,uint flags,IntPtr template);
  [DllImport("kernel32.dll",SetLastError=true)][return:MarshalAs(UnmanagedType.Bool)]
  static extern bool GetFileInformationByHandle(SafeFileHandle h,out Info i);
  [DllImport("kernel32.dll",EntryPoint="GetFileInformationByHandleEx",ExactSpelling=true,SetLastError=true)][return:MarshalAs(UnmanagedType.Bool)]
  static extern bool GetIdentity(SafeFileHandle h,int cls,out FileIdentity identity,uint size);
  [DllImport("kernel32.dll",EntryPoint="GetFileInformationByHandleEx",ExactSpelling=true,SetLastError=true)][return:MarshalAs(UnmanagedType.Bool)]
  static extern bool GetBasic(SafeFileHandle h,int cls,out Basic info,uint size);
  [DllImport("kernel32.dll",SetLastError=true)] static extern uint GetFileType(SafeFileHandle h);
  [DllImport("kernel32.dll",CharSet=CharSet.Unicode,ExactSpelling=true,SetLastError=true)]
  static extern uint GetFinalPathNameByHandleW(SafeFileHandle h,StringBuilder name,uint size,uint flags);
  [DllImport("kernel32.dll",CharSet=CharSet.Unicode,ExactSpelling=true,SetLastError=true)][return:MarshalAs(UnmanagedType.Bool)]
  static extern bool GetVolumeInformationByHandleW(SafeFileHandle h,StringBuilder volume,uint volumeSize,out uint serial,out uint maxComponent,out uint flags,StringBuilder filesystem,uint filesystemSize);
  [DllImport("kernel32.dll",SetLastError=true)][return:MarshalAs(UnmanagedType.Bool)]
  static extern bool SetFileInformationByHandle(SafeFileHandle h,int cls,ref Disposition info,uint size);
  static bool Eq(string a,string b){return String.Equals(a,b,StringComparison.OrdinalIgnoreCase);}
  static bool ValidLocalPath(string p){
    if(String.IsNullOrEmpty(p)||p.Length<4||p.Length>4096||!((p[0]>='A'&&p[0]<='Z')||(p[0]>='a'&&p[0]<='z'))||p[1]!=':'||p[2]!='\\'||p.Substring(2).Contains(":")||p.Contains("/")||p.Contains("\0"))return false;
    if(!Eq(Path.GetFullPath(p),p))return false;
    string[] components=p.Substring(3).Split('\\');if(components.Length>32)return false;
    foreach(string part in components)if(String.IsNullOrEmpty(part)||part.EndsWith(".",StringComparison.Ordinal)||part.EndsWith(" ",StringComparison.Ordinal)||part.IndexOfAny(Path.GetInvalidFileNameChars())>=0)return false;
    return true;
  }
  static string FinalName(SafeFileHandle h){
    StringBuilder sb=new StringBuilder(32768);uint n=GetFinalPathNameByHandleW(h,sb,(uint)sb.Capacity,0);
    if(n==0||n>=sb.Capacity)return null;string s=sb.ToString();
    if(s.StartsWith(@"\\?\UNC\",StringComparison.OrdinalIgnoreCase))return null;
    if(s.StartsWith(@"\\?\",StringComparison.OrdinalIgnoreCase))s=s.Substring(4);return s;
  }
  static bool Allowed(string root,string file){
    if(!ValidLocalPath(root)||!ValidLocalPath(file)||!Eq(Path.GetDirectoryName(file),root))return false;
    string dir=Path.GetFileName(root),name=Path.GetFileName(file);
    // Only a unique inference staging filename. Download parts/final models
    // can predate this transaction, so none may be removed by this adapter.
    return dir=="assistant-temp"&&InferenceName(name);
  }
  // Fixed grammar, no System.dll Regex dependency: /noconfig deliberately
  // suppresses framework response-file references. Exact same lowercase UUID.
  static bool InferenceName(string name){
    const string prefix="inference-",suffix=".gguf";
    if(name==null||name.Length!=prefix.Length+36+suffix.Length||!name.StartsWith(prefix,StringComparison.Ordinal)||!name.EndsWith(suffix,StringComparison.Ordinal))return false;
    for(int n=0;n<36;n++){
      char c=name[prefix.Length+n];
      if(n==8||n==13||n==18||n==23){if(c!='-')return false;}
      else if(!((c>='0'&&c<='9')||(c>='a'&&c<='f')))return false;
    }
    return true;
  }
  static bool Number(string s,out ulong n){return UInt64.TryParse(s,NumberStyles.None,CultureInfo.InvariantCulture,out n)&&n.ToString(CultureInfo.InvariantCulture)==s;}
  static bool ExactDir(SafeFileHandle h,string path,out Info i){
    i=new Info();return !h.IsInvalid&&GetFileType(h)==FILE_TYPE_DISK&&GetFileInformationByHandle(h,out i)&&(i.attrs&ATTR_DIRECTORY)!=0&&(i.attrs&ATTR_REPARSE)==0&&Eq(FinalName(h),path);
  }
  static bool ExactIdentity(SafeFileHandle h,Info i,ulong dev,ulong ino,out FileIdentity id){
    id=new FileIdentity();ulong legacy=((ulong)i.idHigh<<32)|i.idLow;
    // libuv Windows st_dev/st_ino supplies volume serial + 64-bit index.
    // Require NTFS's full 128-bit file identity to match, never truncate a ReFS ID.
    return dev!=0&&ino!=0&&dev<=UInt32.MaxValue&&i.volume==dev&&legacy==ino&&GetIdentity(h,18,out id,(uint)Marshal.SizeOf(typeof(FileIdentity)))&&id.volume!=0&&id.high==0&&id.low==ino&&(uint)id.volume==i.volume;
  }
  static bool IsNtfs(SafeFileHandle h,uint expected){
    StringBuilder fs=new StringBuilder(64);uint serial,max,flags;
    return GetVolumeInformationByHandleW(h,null,0,out serial,out max,out flags,fs,(uint)fs.Capacity)&&serial==expected&&Eq(fs.ToString(),"NTFS");
  }
  static bool Time(long ticks,ulong expectedNs){
    if(ticks<WIN_EPOCH)return false;try{return checked((ulong)(ticks-WIN_EPOCH)*100UL)==expectedNs;}catch{return false;}
  }
  static bool ExactFile(SafeFileHandle h,string path,ulong dev,ulong ino,ulong size,ulong birth,ulong mtime,ulong ctime,FileIdentity rootId){
    if(h.IsInvalid||GetFileType(h)!=FILE_TYPE_DISK||!Eq(FinalName(h),path))return false;
    Info i;FileIdentity id;Basic b;
    if(!GetFileInformationByHandle(h,out i)||(i.attrs&(ATTR_DIRECTORY|ATTR_REPARSE))!=0||i.links!=1||(((ulong)i.sizeHigh<<32)|i.sizeLow)!=size||!ExactIdentity(h,i,dev,ino,out id)||id.volume!=rootId.volume)return false;
    if(!GetBasic(h,0,out b,(uint)Marshal.SizeOf(typeof(Basic)))||(b.attrs&(ATTR_DIRECTORY|ATTR_REPARSE))!=0)return false;
    return Time(b.created,birth)&&Time(b.written,mtime)&&Time(b.changed,ctime);
  }
  public static bool RemoveCaptured(string root,string file,string rootDev,string rootIno,string fileDev,string fileIno,string fileSize,string birthNs,string mtimeNs,string ctimeNs){
    List<SafeFileHandle> dirs=new List<SafeFileHandle>();List<string> names=new List<string>();
    try{
      ulong rd,ri,fd,fi,sz,birth,mtime,ctime;
      if(!Allowed(root,file)||!Number(rootDev,out rd)||!Number(rootIno,out ri)||!Number(fileDev,out fd)||!Number(fileIno,out fi)||!Number(fileSize,out sz)||!Number(birthNs,out birth)||!Number(mtimeNs,out mtime)||!Number(ctimeNs,out ctime)||sz>MAX_BYTES||rd!=fd)return false;
      // Open each canonical ancestor without following its final reparse point,
      // and retain all handles until deletion. No write/delete sharing.
      string current=Path.GetPathRoot(root);Info rootInfo=new Info();
      foreach(string part in root.Substring(current.Length).Split('\\')){
        current=Path.Combine(current,part);SafeFileHandle h=CreateFileW(current,READ_ATTRIBUTES,SHARE_READ,IntPtr.Zero,OPEN_EXISTING,OPEN_REPARSE_POINT|BACKUP_SEMANTICS,IntPtr.Zero);
        dirs.Add(h);names.Add(current);if(!ExactDir(h,current,out rootInfo))return false;
      }
      if(dirs.Count==0)return false;SafeFileHandle rh=dirs[dirs.Count-1];FileIdentity rootId;
      if(!ExactIdentity(rh,rootInfo,rd,ri,out rootId)||!IsNtfs(rh,rootInfo.volume))return false;
      using(SafeFileHandle h=CreateFileW(file,READ_ATTRIBUTES|DELETE,SHARE_READ,IntPtr.Zero,OPEN_EXISTING,OPEN_REPARSE_POINT,IntPtr.Zero)){
        if(!ExactFile(h,file,fd,fi,sz,birth,mtime,ctime,rootId))return false;
        for(int n=0;n<dirs.Count;n++){Info recheck;if(!ExactDir(dirs[n],names[n],out recheck))return false;}
        Info again;FileIdentity againId;if(!ExactDir(rh,root,out again)||!ExactIdentity(rh,again,rd,ri,out againId)||againId.volume!=rootId.volume||!ExactFile(h,file,fd,fi,sz,birth,mtime,ctime,rootId))return false;
        Disposition mark=new Disposition{deleteFile=1};return SetFileInformationByHandle(h,4,ref mark,1);
      }
    }catch{return false;}finally{for(int n=dirs.Count-1;n>=0;n--)dirs[n].Dispose();}
  }
}
