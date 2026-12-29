// TEST-ONLY executable, not linked to the launcher. Fixed synthetic QA namespace.
// No networking, model, privilege change, deletion or runtime fallback.
// Microsoft Learn: winternl NtCreateFile (user mode), OBJECT_ATTRIBUTES,
// CreateFileW sharing, GetFileInformationByHandleEx and FILE_ID_INFO.
// Uses only OBJ_CASE_INSENSITIVE and single-component relative names; deliberately
// does not assert undocumented OBJ_DONT_REPARSE or directory-option combinations.
using System;
using System.IO;
using System.Text;
using System.Globalization;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;

internal static class TimorOwnedInstallLeaseQa {
  const uint TRAVERSE=0x20,READ_ATTRIBUTES=0x80,SYNC=0x100000,DELETE=0x10000,FILE_GENERIC_READ=0x00120089,FILE_GENERIC_WRITE=0x00120116;
  const uint SHARE_READ=1,SHARE_ALL=7,FILE_OPEN=1,FILE_CREATE=2,FILE_OPENED=1,FILE_CREATED=2;
  const uint SYNCHRONOUS_NONALERT=0x20,NON_DIRECTORY=0x40,OPEN_REPARSE=0x00200000,OBJ_CASE_INSENSITIVE=0x40;
  const uint ATTR_DIRECTORY=0x10,ATTR_REPARSE=0x400,ATTR_NORMAL=0x80,FILE_TYPE_DISK=1;
  const uint WIN_OPEN_EXISTING=3,GENERIC_READ=0x80000000,GENERIC_WRITE=0x40000000;
  const int SHARING_VIOLATION=32;
  const int NAME_COLLISION=unchecked((int)0xc0000035);
  static readonly byte[] Payload=Encoding.ASCII.GetBytes("GGUF synthetic Windows QA only; not a model");
  [StructLayout(LayoutKind.Sequential)] struct FT {public uint low,high;}
  [StructLayout(LayoutKind.Sequential)] struct Info {
    public uint attrs;public FT created,accessed,written;public uint volume,sizeHigh,sizeLow,links,idHigh,idLow;
  }
  [StructLayout(LayoutKind.Sequential)] struct Identity {public ulong volume,low,high;}
  [StructLayout(LayoutKind.Sequential)] struct AttrTag {public uint attrs,tag;}
  [StructLayout(LayoutKind.Sequential)] struct UnicodeString {public ushort length,maximumLength;public IntPtr buffer;}
  [StructLayout(LayoutKind.Sequential)] struct ObjectAttributes {public uint length;public IntPtr rootDirectory,objectName;public uint attributes;public IntPtr securityDescriptor,securityQualityOfService;}
  [StructLayout(LayoutKind.Sequential)] struct IoStatusBlock {public IntPtr status;public UIntPtr information;}
  [DllImport("ntdll.dll",ExactSpelling=true)] static extern int NtCreateFile(ref IntPtr handle,uint desiredAccess,ref ObjectAttributes attributes,out IoStatusBlock io,IntPtr allocationSize,uint fileAttributes,uint shareAccess,uint disposition,uint options,IntPtr ea,uint eaLength);
  [DllImport("kernel32.dll",SetLastError=true)][return:MarshalAs(UnmanagedType.Bool)] static extern bool GetFileInformationByHandle(SafeFileHandle h,out Info info);
  [DllImport("kernel32.dll",EntryPoint="GetFileInformationByHandleEx",ExactSpelling=true,SetLastError=true)][return:MarshalAs(UnmanagedType.Bool)] static extern bool GetIdentity(SafeFileHandle h,int cls,out Identity id,uint size);
  [DllImport("kernel32.dll",EntryPoint="GetFileInformationByHandleEx",ExactSpelling=true,SetLastError=true)][return:MarshalAs(UnmanagedType.Bool)] static extern bool GetTag(SafeFileHandle h,int cls,out AttrTag tag,uint size);
  [DllImport("kernel32.dll",SetLastError=true)] static extern uint GetFileType(SafeFileHandle h);
  [DllImport("kernel32.dll",CharSet=CharSet.Unicode,ExactSpelling=true,SetLastError=true)] static extern uint GetFinalPathNameByHandleW(SafeFileHandle h,StringBuilder name,uint size,uint flags);
  [DllImport("kernel32.dll",CharSet=CharSet.Unicode,ExactSpelling=true,SetLastError=true)][return:MarshalAs(UnmanagedType.Bool)] static extern bool GetVolumeInformationByHandleW(SafeFileHandle h,StringBuilder name,uint nameSize,out uint serial,out uint maxComponent,out uint flags,StringBuilder filesystem,uint filesystemSize);
  [DllImport("kernel32.dll",CharSet=CharSet.Unicode,ExactSpelling=true,SetLastError=true)] static extern SafeFileHandle CreateFileW(string file,uint access,uint share,IntPtr security,uint disposition,uint flags,IntPtr template);
  [DllImport("kernel32.dll",CharSet=CharSet.Unicode,ExactSpelling=true,SetLastError=true)][return:MarshalAs(UnmanagedType.Bool)] static extern bool MoveFileExW(string from,string to,uint flags);
  [DllImport("kernel32.dll",SetLastError=true)][return:MarshalAs(UnmanagedType.Bool)] static extern bool WriteFile(SafeFileHandle handle,byte[] buffer,uint len,out uint written,IntPtr overlapped);
  [DllImport("kernel32.dll",SetLastError=true)][return:MarshalAs(UnmanagedType.Bool)] static extern bool ReadFile(SafeFileHandle handle,[Out] byte[] buffer,uint len,out uint read,IntPtr overlapped);
  [DllImport("kernel32.dll",SetLastError=true)][return:MarshalAs(UnmanagedType.Bool)] static extern bool SetFilePointerEx(SafeFileHandle handle,long distance,out long pos,uint method);
  [DllImport("kernel32.dll",SetLastError=true)][return:MarshalAs(UnmanagedType.Bool)] static extern bool FlushFileBuffers(SafeFileHandle handle);
  static bool Eq(string a,string b){return String.Equals(a,b,StringComparison.OrdinalIgnoreCase);}
  static bool Same(Identity a,Identity b){return a.volume==b.volume&&a.low==b.low&&a.high==b.high;}
  static void Require(bool ok,string code){if(!ok)throw new InvalidOperationException(code);}
  static bool ValidComponent(string s){return !String.IsNullOrEmpty(s)&&s.Length<=255&&s!="."&&s!=".."&&!s.EndsWith(".",StringComparison.Ordinal)&&!s.EndsWith(" ",StringComparison.Ordinal)&&s.IndexOfAny(Path.GetInvalidFileNameChars())<0&&!s.Contains("\\")&&!s.Contains("/")&&!s.Contains(":")&&!s.Contains("\0");}
  static bool ValidLocal(string p){
    if(String.IsNullOrEmpty(p)||p.Length<4||p.Length>4096||!Char.IsLetter(p[0])||p[0]>127||p[1]!=':'||p[2]!='\\'||p.Contains("/")||p.Substring(2).Contains(":"))return false;
    if(!Eq(Path.GetFullPath(p),p))return false;
    string[] components=p.Substring(3).Split('\\');if(components.Length>32)return false;
    foreach(string s in components)if(!ValidComponent(s))return false;return true;
  }
  static bool QaName(string s){const string prefix="timor-owned-install-native-qa-";if(s==null||s.Length!=prefix.Length+6||!s.StartsWith(prefix,StringComparison.Ordinal))return false;for(int n=prefix.Length;n<s.Length;n++){char c=s[n];if(!((c>='a'&&c<='z')||(c>='A'&&c<='Z')||(c>='0'&&c<='9')))return false;}return true;}
  static string FinalName(SafeFileHandle h){StringBuilder b=new StringBuilder(32768);uint n=GetFinalPathNameByHandleW(h,b,(uint)b.Capacity,0);if(n==0||n>=b.Capacity)return null;string s=b.ToString();if(s.StartsWith(@"\\?\UNC\",StringComparison.OrdinalIgnoreCase))return null;if(s.StartsWith(@"\\?\",StringComparison.OrdinalIgnoreCase))s=s.Substring(4);return s;}
  static ulong Size(Info i){return ((ulong)i.sizeHigh<<32)|i.sizeLow;}
  static bool Inspect(SafeFileHandle h,string expected,bool directory,out Info info,out Identity id){
    info=new Info();id=new Identity();AttrTag tag;
    if(h==null||h.IsInvalid||h.IsClosed||GetFileType(h)!=FILE_TYPE_DISK||!GetFileInformationByHandle(h,out info)||!GetTag(h,9,out tag,(uint)Marshal.SizeOf(typeof(AttrTag)))||!GetIdentity(h,18,out id,(uint)Marshal.SizeOf(typeof(Identity))))return false;
    if((info.attrs&ATTR_REPARSE)!=0||(tag.attrs&ATTR_REPARSE)!=0||tag.tag!=0||((info.attrs&ATTR_DIRECTORY)!=0)!=directory||((tag.attrs&ATTR_DIRECTORY)!=0)!=directory||(!directory&&info.links!=1)||!Eq(FinalName(h),expected))return false;
    ulong legacy=((ulong)info.idHigh<<32)|info.idLow;return id.volume!=0&&id.low!=0&&id.high==0&&(uint)id.volume==info.volume&&legacy==id.low;
  }
  static bool Ntfs(SafeFileHandle h,Info info){StringBuilder fs=new StringBuilder(64);uint serial,max,flags;return GetVolumeInformationByHandleW(h,null,0,out serial,out max,out flags,fs,(uint)fs.Capacity)&&serial==info.volume&&Eq(fs.ToString(),"NTFS");}
  // Only documented user-mode flags. The only absolute open is the drive root.
  // All remaining opens receive exactly ONE validated relative component, and
  // the retained parent handle is the result of a preceding NtCreateFile.
  static SafeFileHandle OpenRaw(SafeFileHandle parent,string name,uint access,uint share,uint disposition,uint options,out int status){
    if(parent!=null&&!ValidComponent(name))throw new InvalidOperationException("invalid-component");
    IntPtr str=Marshal.StringToHGlobalUni(name),u=IntPtr.Zero,raw=IntPtr.Zero;
    try{
      UnicodeString us=new UnicodeString{length=checked((ushort)(name.Length*2)),maximumLength=checked((ushort)(name.Length*2+2)),buffer=str};
      u=Marshal.AllocHGlobal(Marshal.SizeOf(typeof(UnicodeString)));Marshal.StructureToPtr(us,u,false);
      ObjectAttributes oa=new ObjectAttributes{length=(uint)Marshal.SizeOf(typeof(ObjectAttributes)),rootDirectory=parent==null?IntPtr.Zero:parent.DangerousGetHandle(),objectName=u,attributes=OBJ_CASE_INSENSITIVE};
      IoStatusBlock io;status=NtCreateFile(ref raw,access,ref oa,out io,IntPtr.Zero,disposition==FILE_CREATE?ATTR_NORMAL:0,share,disposition,options,IntPtr.Zero,0);
      if(status!=0){Require(raw==IntPtr.Zero||raw==new IntPtr(-1),"unexpected-failure-handle");return null;}
      Require(raw!=IntPtr.Zero&&raw!=new IntPtr(-1),"invalid-success-handle");
      SafeFileHandle h=new SafeFileHandle(raw,true);if(io.information.ToUInt64()!=(disposition==FILE_CREATE?FILE_CREATED:FILE_OPENED)){h.Dispose();throw new InvalidOperationException("unexpected-disposition");}return h;
    }finally{if(u!=IntPtr.Zero)Marshal.FreeHGlobal(u);Marshal.FreeHGlobal(str);}
  }
  sealed class DirectoryLease:IDisposable{
    readonly List<SafeFileHandle> handles=new List<SafeFileHandle>();readonly List<string> paths=new List<string>();readonly List<Identity> ids=new List<Identity>();
    public SafeFileHandle Root{get{return handles[handles.Count-1];}}
    public Identity Id{get{return ids[ids.Count-1];}}
    public void Add(SafeFileHandle h,string p){Info info;Identity id;try{Require(Inspect(h,p,true,out info,out id)&&Ntfs(h,info),"directory-identity-or-ntfs");if(ids.Count!=0)Require(id.volume==ids[0].volume,"volume-changed");handles.Add(h);paths.Add(p);ids.Add(id);}catch{if(h!=null)h.Dispose();throw;}}
    public void Check(){for(int n=0;n<handles.Count;n++){Info i;Identity id;Require(Inspect(handles[n],paths[n],true,out i,out id)&&Same(id,ids[n]),"retained-directory-changed");}}
    public void Dispose(){for(int n=handles.Count-1;n>=0;n--)handles[n].Dispose();}
  }
  static SafeFileHandle OpenDir(SafeFileHandle parent,string name,out int status){return OpenRaw(parent,name,TRAVERSE|READ_ATTRIBUTES|SYNC,SHARE_READ,FILE_OPEN,SYNCHRONOUS_NONALERT|OPEN_REPARSE,out status);}
  static DirectoryLease Lease(string stage){DirectoryLease d=new DirectoryLease();try{string drive=Path.GetPathRoot(stage),current=drive;int status;d.Add(OpenDir(null,@"\??\"+drive,out status),drive);foreach(string component in stage.Substring(drive.Length).Split('\\')){current=Path.Combine(current,component);d.Add(OpenDir(d.Root,component,out status),current);}d.Check();return d;}catch{d.Dispose();throw;}}
  static bool Regular(SafeFileHandle h,string p,Identity root,out Info info,out Identity id){return Inspect(h,p,false,out info,out id)&&id.volume==root.volume;}
  static SafeFileHandle OpenFile(SafeFileHandle parent,string name,bool create,out int status){return OpenRaw(parent,name,FILE_GENERIC_READ|(create?FILE_GENERIC_WRITE:0)|SYNC,0,create?FILE_CREATE:FILE_OPEN,SYNCHRONOUS_NONALERT|NON_DIRECTORY|OPEN_REPARSE,out status);}
  static void CheckFixture(DirectoryLease d,SafeFileHandle h,string p,Identity expected){d.Check();Info i;Identity id;Require(Inspect(h,p,true,out i,out id)&&Same(id,expected),"fixture-root-changed");}
  static bool BytesEqual(byte[] a,byte[] b){if(a.Length!=b.Length)return false;for(int i=0;i<a.Length;i++)if(a[i]!=b[i])return false;return true;}
  static void ReadExact(SafeFileHandle h,byte[] expected){long pos;uint got;byte[] b=new byte[expected.Length];Require(SetFilePointerEx(h,0,out pos,0)&&pos==0&&ReadFile(h,b,(uint)b.Length,out got,IntPtr.Zero)&&got==b.Length&&BytesEqual(b,expected),"synthetic-read");}
  static void WriteExact(SafeFileHandle h,byte[] data){uint wrote;Require(WriteFile(h,data,(uint)data.Length,out wrote,IntPtr.Zero)&&wrote==data.Length&&FlushFileBuffers(h),"synthetic-write");ReadExact(h,data);}
  static void DenyShare(string path,uint access){using(SafeFileHandle probe=CreateFileW(@"\\?\"+path,access,SHARE_ALL,IntPtr.Zero,WIN_OPEN_EXISTING,OPEN_REPARSE,IntPtr.Zero)){int error=Marshal.GetLastWin32Error();Require(probe.IsInvalid&&error==SHARING_VIOLATION,"share-violation-not-proven");}}
  static string Token(Identity id){return id.volume.ToString(CultureInfo.InvariantCulture)+":"+id.low.ToString(CultureInfo.InvariantCulture)+":"+id.high.ToString(CultureInfo.InvariantCulture);}
  static int Main(string[] args){
    try{
      Require(Environment.OSVersion.Platform==PlatformID.Win32NT&&IntPtr.Size==8&&args.Length==3,"windows-x64-only");
      Require(Marshal.SizeOf(typeof(UnicodeString))==16&&Marshal.SizeOf(typeof(ObjectAttributes))==48&&Marshal.SizeOf(typeof(IoStatusBlock))==16&&Marshal.SizeOf(typeof(Identity))==24&&Marshal.SizeOf(typeof(Info))==52,"native-abi");
      string stage=args[0],temp=Path.GetFullPath(Path.GetTempPath()).TrimEnd('\\');ulong expectedDev,expectedIno;
      Require(ValidLocal(stage)&&Eq(Path.GetDirectoryName(stage),temp)&&QaName(Path.GetFileName(stage))&&UInt64.TryParse(args[1],NumberStyles.None,CultureInfo.InvariantCulture,out expectedDev)&&UInt64.TryParse(args[2],NumberStyles.None,CultureInfo.InvariantCulture,out expectedIno),"fixed-qa-root-only");
      expectedDev=UInt64.Parse(args[1],CultureInfo.InvariantCulture);expectedIno=UInt64.Parse(args[2],CultureInfo.InvariantCulture);
      using(DirectoryLease d=Lease(stage)){
        Require((uint)d.Id.volume==expectedDev&&d.Id.low==expectedIno&&d.Id.high==0,"node-root-identity");Console.WriteLine("PASS ROOTED_NTFS_NODE_IDENTITY");
        string fixture=Path.Combine(stage,"fixture"),foreign=Path.Combine(stage,"foreign"),slot=Path.Combine(fixture,"slot-1.gguf"),receipt=Path.Combine(fixture,"slot-1.receipt.json");int status;
        using(SafeFileHandle fr=OpenDir(d.Root,"fixture",out status))using(SafeFileHandle ext=OpenDir(d.Root,"foreign",out status)){
          Info fi,ei;Identity fid,eid;Require(Inspect(fr,fixture,true,out fi,out fid)&&fid.volume==d.Id.volume&&Inspect(ext,foreign,true,out ei,out eid)&&eid.volume==d.Id.volume&&!Same(fid,eid),"fixture-root-identity");
          foreach(string bad in new string[]{"..",".","..\\foreign","junction\\sentinel.bin","C:\\outside","slot-1.gguf:ads","slot-1.gguf.","slot-1.gguf ","/outside",""})Require(!ValidComponent(bad),"component-validation");Console.WriteLine("PASS SINGLE_COMPONENT_VALIDATION");
          // Final junction itself is either refused by NtCreateFile or rejected on
          // the returned handle. Never pass a compound path through it.
          using(SafeFileHandle junction=OpenDir(fr,"junction",out status)){Info j;Identity jid;Require(junction==null||!Inspect(junction,Path.Combine(fixture,"junction"),true,out j,out jid),"junction-accepted");if(junction!=null){AttrTag tag;Require(GetTag(junction,9,out tag,(uint)Marshal.SizeOf(typeof(AttrTag)))&&(tag.attrs&ATTR_REPARSE)!=0&&tag.tag!=0,"junction-tag-not-proven");}}
          Console.WriteLine("PASS FINAL_JUNCTION_REJECTED");
          using(SafeFileHandle h=OpenFile(fr,"hardlink.gguf",false,out status)){Info i;Identity id;Require(h!=null&&GetFileInformationByHandle(h,out i)&&i.links>=2&&!Regular(h,Path.Combine(fixture,"hardlink.gguf"),fid,out i,out id),"hardlink-not-rejected");}Console.WriteLine("PASS HARDLINK_REJECTED");
          using(SafeFileHandle h=OpenFile(fr,"preexisting.gguf",true,out status))Require(h==null&&status==NAME_COLLISION,"preexisting-not-collision");Console.WriteLine("PASS PREEXISTING_NO_CLOBBER");
          CheckFixture(d,fr,fixture,fid);Identity first;Info initial;using(SafeFileHandle h=OpenFile(fr,"slot-1.gguf",true,out status)){
            Require(Regular(h,slot,fid,out initial,out first)&&Size(initial)==0,"fresh-exclusive-slot");
            // Competing data access and DELETE open must fail, not merely a path check.
            DenyShare(slot,GENERIC_READ);DenyShare(slot,GENERIC_WRITE);DenyShare(slot,DELETE);Console.WriteLine("PASS DATA_NO_SHARE");
            using(SafeFileHandle race=OpenFile(fr,"slot-1.gguf",true,out status))Require(race==null&&status!=0,"concurrent-create-accepted");
            string moved=Path.Combine(stage,"fixture-moved");Require(!Directory.Exists(moved)&&!File.Exists(moved),"rename-destination-exists");Require(!MoveFileExW(@"\\?\"+fixture,@"\\?\"+moved,0),"held-directory-rename-succeeded");d.Check();Info again;Identity aid;Require(Inspect(fr,fixture,true,out again,out aid)&&Same(fid,aid),"fixture-renamed");Console.WriteLine("PASS HELD_DIRECTORY_RENAME_REFUSED");
            CheckFixture(d,fr,fixture,fid);WriteExact(h,Payload);CheckFixture(d,fr,fixture,fid);Info verified;Identity vid;Require(Regular(h,slot,fid,out verified,out vid)&&Same(first,vid)&&Size(verified)==(ulong)Payload.Length,"owned-write-identity");d.Check();
            byte[] receiptBytes=Encoding.ASCII.GetBytes("QA_RECEIPT_V1:"+Token(fid)+":"+Token(first));
            CheckFixture(d,fr,fixture,fid);using(SafeFileHandle rh=OpenFile(fr,"slot-1.receipt.json",true,out status)){Info ri;Identity rid;Require(Regular(rh,receipt,fid,out ri,out rid)&&Size(ri)==0,"receipt-exclusive");WriteExact(rh,receiptBytes);Info end;Identity endId;Require(Regular(rh,receipt,fid,out end,out endId)&&Same(rid,endId)&&Size(end)==(ulong)receiptBytes.Length,"receipt-identity");}
            CheckFixture(d,fr,fixture,fid);Console.WriteLine("PASS EXCLUSIVE_WRITE_AND_RECEIPT");Console.WriteLine("QA_FIXTURE_ID="+Token(fid));Console.WriteLine("QA_OWNED_FILE_ID="+Token(first));
          }
          CheckFixture(d,fr,fixture,fid);using(SafeFileHandle reopened=OpenFile(fr,"slot-1.gguf",false,out status)){Info i;Identity id;Require(Regular(reopened,slot,fid,out i,out id)&&Same(first,id)&&Size(i)==(ulong)Payload.Length,"reopened-identity");ReadExact(reopened,Payload);}
          using(SafeFileHandle reopenedReceipt=OpenFile(fr,"slot-1.receipt.json",false,out status)){Info i;Identity id;byte[] b=Encoding.ASCII.GetBytes("QA_RECEIPT_V1:"+Token(fid)+":"+Token(first));Require(Regular(reopenedReceipt,receipt,fid,out i,out id)&&Size(i)==(ulong)b.Length,"receipt-reopened");ReadExact(reopenedReceipt,b);}
          using(SafeFileHandle race=OpenFile(fr,"slot-1.gguf",true,out status))Require(race==null&&status==NAME_COLLISION,"closed-slot-clobber");using(SafeFileHandle race=OpenFile(fr,"slot-1.receipt.json",true,out status))Require(race==null&&status==NAME_COLLISION,"receipt-clobber");Console.WriteLine("PASS REOPEN_IDENTITY_AND_NO_CLOBBER");
        }d.Check();
      }Console.WriteLine("ASSISTANT_INSTALL_WINDOWS_LEASE_QA_PASS");return 0;
    }catch(InvalidOperationException e){Console.Error.WriteLine("QA_REFUSED:"+e.Message);return 1;}catch{Console.Error.WriteLine("QA_REFUSED:unexpected-native-or-environment-error");return 1;}
  }
}
