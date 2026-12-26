// Dormant local-proxy host, not a TUN adapter. Never enable without reviewed native proof.
using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Security.Principal;
using System.Security.AccessControl;
using System.Collections.Generic;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using Microsoft.Win32.SafeHandles;

internal static class ProxyHost
{
    const uint CREATE_SUSPENDED=0x4, CREATE_NEW_PROCESS_GROUP=0x200, EXTENDED_STARTUPINFO_PRESENT=0x80000, CREATE_UNICODE_ENVIRONMENT=0x400;
    const uint STARTF_USESTDHANDLES=0x100, JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE=0x2000;
    const uint WAIT_OBJECT_0=0, WAIT_TIMEOUT=258, HANDLE_FLAG_INHERIT=1;
    const uint GENERIC_WRITE=0x40000000, OPEN_EXISTING=3, CTRL_BREAK_EVENT=1;
    static readonly bool RuntimeEnabled=false;
    const string ExeHash="221a7ecb4e3caa723f77976ed4e085d625f54d776d1425492aeef4a90cb814d6";
    const string DllHash="605af9efeb8daeab3926f6c3f34e0f075edf31645e2952be2e2a5dca13a97fc2";
    static readonly IntPtr InvalidHandle=new IntPtr(-1);

    [StructLayout(LayoutKind.Sequential)] struct SecurityAttributes { public int Length; public IntPtr Descriptor; [MarshalAs(UnmanagedType.Bool)] public bool Inherit; }
    [StructLayout(LayoutKind.Sequential)] struct StartupInfo {
        public int cb; public IntPtr reserved,desktop,title; public int x,y,xSize,ySize,xChars,yChars,fillAttribute; public uint flags; public short showWindow,reserved2; public IntPtr reserved2Pointer,stdInput,stdOutput,stdError;
    }
    [StructLayout(LayoutKind.Sequential)] struct StartupInfoEx { public StartupInfo info; public IntPtr attributes; }
    [StructLayout(LayoutKind.Sequential)] struct ProcessInfo { public IntPtr process,thread; public uint processId,threadId; }
    [StructLayout(LayoutKind.Sequential)] struct BasicLimits {
        public long perProcessUserTime,perJobUserTime; public uint flags; public UIntPtr minimumWorkingSet,maximumWorkingSet; public uint activeProcessLimit; public UIntPtr affinity; public uint priorityClass,schedulingClass;
    }
    [StructLayout(LayoutKind.Sequential)] struct IoCounters { public ulong read,write,other,readBytes,writeBytes,otherBytes; }
    [StructLayout(LayoutKind.Sequential)] struct ExtendedLimits {
        public BasicLimits basic; public IoCounters io; public UIntPtr processMemory,jobMemory,peakProcessMemory,peakJobMemory;
    }
    [DllImport("kernel32.dll",SetLastError=true)] [return:MarshalAs(UnmanagedType.Bool)] static extern bool CreatePipe(out IntPtr read,out IntPtr write,ref SecurityAttributes attrs,int size);
    [DllImport("kernel32.dll",SetLastError=true)] [return:MarshalAs(UnmanagedType.Bool)] static extern bool SetHandleInformation(IntPtr handle,uint mask,uint flags);
    [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)] static extern IntPtr CreateFile(string file,uint access,uint share,ref SecurityAttributes attrs,uint creation,uint flags,IntPtr template);
    [DllImport("kernel32.dll",SetLastError=true)] static extern IntPtr CreateJobObject(IntPtr trans,string name);
    [DllImport("kernel32.dll",SetLastError=true)] [return:MarshalAs(UnmanagedType.Bool)] static extern bool SetInformationJobObject(IntPtr job,int info,ref ExtendedLimits limits,uint size);
    [DllImport("kernel32.dll",SetLastError=true)] [return:MarshalAs(UnmanagedType.Bool)] static extern bool AssignProcessToJobObject(IntPtr job,IntPtr process);
    [DllImport("kernel32.dll",SetLastError=true)] [return:MarshalAs(UnmanagedType.Bool)] static extern bool TerminateJobObject(IntPtr job,uint code);
    [DllImport("kernel32.dll",SetLastError=true)] [return:MarshalAs(UnmanagedType.Bool)] static extern bool TerminateProcess(IntPtr process,uint code);
    [DllImport("kernel32.dll",SetLastError=true)] static extern uint ResumeThread(IntPtr thread);
    [DllImport("kernel32.dll",SetLastError=true)] static extern uint WaitForSingleObject(IntPtr handle,uint ms);
    [DllImport("kernel32.dll",SetLastError=true)] [return:MarshalAs(UnmanagedType.Bool)] static extern bool GetExitCodeProcess(IntPtr process,out uint code);
    [DllImport("kernel32.dll",SetLastError=true)] [return:MarshalAs(UnmanagedType.Bool)] static extern bool CloseHandle(IntPtr handle);
    [DllImport("kernel32.dll",SetLastError=true)] [return:MarshalAs(UnmanagedType.Bool)] static extern bool InitializeProcThreadAttributeList(IntPtr list,int count,uint flags,ref IntPtr size);
    [DllImport("kernel32.dll",SetLastError=true)] [return:MarshalAs(UnmanagedType.Bool)] static extern bool UpdateProcThreadAttribute(IntPtr list,uint flags,IntPtr attribute,IntPtr value,IntPtr size,IntPtr prev,IntPtr returned);
    [DllImport("kernel32.dll")] static extern void DeleteProcThreadAttributeList(IntPtr list);
    [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)] [return:MarshalAs(UnmanagedType.Bool)]
    static extern bool CreateProcess(string application,StringBuilder command,IntPtr processAttrs,IntPtr threadAttrs,bool inherit,uint flags,IntPtr env,string cwd,ref StartupInfoEx start,out ProcessInfo info);
    [DllImport("kernel32.dll",SetLastError=true)] [return:MarshalAs(UnmanagedType.Bool)] static extern bool FreeConsole();
    [DllImport("kernel32.dll",SetLastError=true)] [return:MarshalAs(UnmanagedType.Bool)] static extern bool AllocConsole();
    [DllImport("kernel32.dll",SetLastError=true)] [return:MarshalAs(UnmanagedType.Bool)] static extern bool SetConsoleCtrlHandler(IntPtr handler,bool add);
    [DllImport("kernel32.dll",SetLastError=true)] [return:MarshalAs(UnmanagedType.Bool)] static extern bool GenerateConsoleCtrlEvent(uint signal,uint group);

    [StructLayout(LayoutKind.Sequential)] struct Accounting {public long totalUser,totalKernel,periodUser,periodKernel;public uint faults,total,active,terminated;}
    [DllImport("kernel32.dll",SetLastError=true)] [return:MarshalAs(UnmanagedType.Bool)] static extern bool QueryInformationJobObject(IntPtr job,int info,out Accounting accounting,uint size,IntPtr returned);
    [DllImport("kernel32.dll",SetLastError=true)] static extern IntPtr GetStdHandle(int index);
    [DllImport("kernel32.dll",SetLastError=true)] [return:MarshalAs(UnmanagedType.Bool)] static extern bool GetNamedPipeServerProcessId(IntPtr pipe,out uint id);
    [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)] static extern uint GetFinalPathNameByHandle(SafeFileHandle file,StringBuilder path,uint size,uint flags);
    [StructLayout(LayoutKind.Sequential)] struct FileTime {public uint low,high;}
    [DllImport("kernel32.dll",SetLastError=true)] [return:MarshalAs(UnmanagedType.Bool)] static extern bool GetProcessTimes(IntPtr process,out FileTime created,out FileTime exited,out FileTime kernel,out FileTime user);
    [StructLayout(LayoutKind.Sequential)] struct FileIdentity {public uint attributes;public FileTime created,accessed,written;public uint volume,sizeHigh,sizeLow,links,indexHigh,indexLow;}
    [DllImport("kernel32.dll",SetLastError=true)] [return:MarshalAs(UnmanagedType.Bool)] static extern bool GetFileInformationByHandle(SafeFileHandle h,out FileIdentity identity);
    [DllImport("advapi32.dll",SetLastError=true)] static extern uint GetSecurityInfo(SafeFileHandle h,uint objectType,uint information,out IntPtr owner,out IntPtr group,out IntPtr dacl,out IntPtr sacl,out IntPtr descriptor);
    [DllImport("advapi32.dll",SetLastError=true)] static extern uint GetSecurityDescriptorLength(IntPtr descriptor);
    [DllImport("kernel32.dll")] static extern IntPtr LocalFree(IntPtr p);
    [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)] static extern SafeFileHandle CreateFileW(string file,uint access,uint share,IntPtr attrs,uint disposition,uint flags,IntPtr template);
    static readonly SecurityIdentifier User=WindowsIdentity.GetCurrent().User;
    static readonly HashSet<string> TrustedOwners=new HashSet<string>(StringComparer.Ordinal){"S-1-5-18","S-1-5-32-544","S-1-5-80-956008885-3418522649-1831038044-1853292631-2271478464"}; // SYSTEM, Administrators, TrustedInstaller
    static bool ValidHandle(IntPtr h){return h!=IntPtr.Zero&&h!=InvalidHandle;}
    static void Check(bool ok){if(!ok)throw new InvalidOperationException("native proxy guard failed");}
    static void Close(ref IntPtr p){if(ValidHandle(p))CloseHandle(p);p=IntPtr.Zero;}
    static void CanonicalHandle(SafeFileHandle h,string p,bool directory){
        Check(!h.IsInvalid);FileIdentity identity;Check(GetFileInformationByHandle(h,out identity));
        Check((identity.attributes&0x400)==0&&((identity.attributes&0x10)!=0)==directory);
        var actual=new StringBuilder(32768);uint size=GetFinalPathNameByHandle(h,actual,(uint)actual.Capacity,0);
        Check(size>0&&size<actual.Capacity&&String.Equals(actual.ToString(),"\\\\?\\"+Path.GetFullPath(p),StringComparison.OrdinalIgnoreCase));
    }
    static SafeFileHandle OpenProtected(string p,bool directory){
        Check(Path.IsPathRooted(p));var h=CreateFileW(p,0x20000|0x80,directory?3u:1u,IntPtr.Zero,3,0x02000000|0x00200000,IntPtr.Zero); // never share DELETE; files never share WRITE
        try{
            CanonicalHandle(h,p,directory);
            IntPtr owner,group,dacl,sacl,descriptor;Check(GetSecurityInfo(h,1,1|4,out owner,out group,out dacl,out sacl,out descriptor)==0);
            try{
                Check(dacl!=IntPtr.Zero&&descriptor!=IntPtr.Zero);uint length=GetSecurityDescriptorLength(descriptor);Check(length>0&&length<65536);
                var bytes=new byte[length];Marshal.Copy(descriptor,bytes,0,(int)length);
                var acl=new RawSecurityDescriptor(bytes,0);Check(acl.Owner!=null&&TrustedOwners.Contains(acl.Owner.Value)&&acl.DiscretionaryAcl!=null);
                const uint mutate=0x2|0x4|0x10|0x100|0x40|0x10000|0x40000|0x80000|0x40000000|0x10000000;
                foreach(GenericAce generic in acl.DiscretionaryAcl){
                    if((generic.AceFlags&AceFlags.InheritOnly)!=0)continue;
                    var ace=generic as CommonAce;Check(ace!=null&&!ace.IsCallback);
                    if(ace.AceQualifier==AceQualifier.AccessDenied)continue;
                    Check(ace.AceQualifier==AceQualifier.AccessAllowed);
                    if(((uint)ace.AccessMask&mutate)!=0)Check(TrustedOwners.Contains(ace.SecurityIdentifier.Value));
                }
            }finally{if(descriptor!=IntPtr.Zero)LocalFree(descriptor);}
            return h;
        }catch{h.Dispose();throw;}
    }
    sealed class InstallLease:IDisposable{
        public string Directory;public readonly List<SafeFileHandle> Handles=new List<SafeFileHandle>();
        public void Add(string p,bool directory){Handles.Add(OpenProtected(p,directory));}
        public void AddAncestors(string path){string root=Path.GetPathRoot(path);Check(root!=null&&root.Length==3&&root[1]==':');Add(root,true);string at=root;foreach(string part in path.Substring(root.Length).Split(new[]{'\\'},StringSplitOptions.RemoveEmptyEntries)){at=Path.Combine(at,part);Add(at,true);}}
        public void Dispose(){for(int i=Handles.Count-1;i>=0;i--)Handles[i].Dispose();Handles.Clear();}
    }
    static FileStream OpenPinned(string path,string expected){
        // InstallLease already holds protected no-write/no-delete handles for the whole helper lifetime.
        var f=new FileStream(path,FileMode.Open,FileAccess.Read,FileShare.Read);
        try{Check(f.Length>0&&f.Length<134217728);using(var sha=SHA256.Create())Check(BitConverter.ToString(sha.ComputeHash(f)).Replace("-","").ToLowerInvariant()==expected);f.Position=0;return f;}catch{f.Dispose();throw;}
    }
    static InstallLease Install(){
        Check(Environment.OSVersion.Platform==PlatformID.Win32NT&&Environment.Is64BitOperatingSystem&&IntPtr.Size==8);
        string programFiles=Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles,Environment.SpecialFolderOption.DoNotVerify);
        Check(!String.IsNullOrEmpty(programFiles));var lease=new InstallLease();
        try{
            string root=Path.Combine(programFiles,"TimorVpnCore"),dir=Path.Combine(root,"1.14.11");lease.AddAncestors(dir);
            string helper=Process.GetCurrentProcess().MainModule.FileName;
            Check(String.Equals(Path.GetFullPath(helper),Path.Combine(dir,"TimorVpnHost.exe"),StringComparison.OrdinalIgnoreCase));
            lease.Add(helper,false);lease.Add(Path.Combine(dir,"sing-box.exe"),false);lease.Add(Path.Combine(dir,"libcronet.dll"),false);lease.Add(Path.Combine(dir,"LICENSE"),false);
            lease.Directory=dir;return lease;
        }catch{lease.Dispose();throw;}
    }
    static void ProveParent(Process parent,uint id,ulong expected){
        IntPtr h=parent.Handle;FileTime created,exited,kernel,user;
        Check(WaitForSingleObject(h,0)==WAIT_TIMEOUT);Check(GetProcessTimes(h,out created,out exited,out kernel,out user));
        Check((((ulong)created.high<<32)|created.low)==expected);
        uint peer;Check(GetNamedPipeServerProcessId(GetStdHandle(-10),out peer)&&peer==id&&WaitForSingleObject(h,0)==WAIT_TIMEOUT);
    }
    static EventWaitHandle OwnedEvent(string name){
        var security=new EventWaitHandleSecurity();security.SetAccessRuleProtection(true,false);security.SetOwner(User);
        security.AddAccessRule(new EventWaitHandleAccessRule(User,EventWaitHandleRights.FullControl,AccessControlType.Allow));
        bool created;var e=new EventWaitHandle(false,EventResetMode.AutoReset,name,out created,security);if(!created){e.Dispose();throw new InvalidOperationException();}return e;
    }
    static Dictionary<string,object> Obj(object v){var d=v as Dictionary<string,object>;Check(d!=null);return d;}
    static object[] Arr(object v){var a=v as object[];Check(a!=null);return a;}
    static void Keys(Dictionary<string,object> d,string required,string optional=""){
        var req=required.Split(new[]{' '},StringSplitOptions.RemoveEmptyEntries);var allowed=new HashSet<string>(req);foreach(var k in optional.Split(new[]{' '},StringSplitOptions.RemoveEmptyEntries))allowed.Add(k);
        foreach(var k in req)Check(d.ContainsKey(k));foreach(var k in d.Keys)Check(allowed.Contains(k));
    }
    static string Text(object o,int max){var s=o as string;Check(s!=null&&s.Length>0&&s.Length<=max&&!Regex.IsMatch(s,"[\\x00-\\x20\\x7f-\\x9f\\\\]"));return s;}
    static bool Is(object o,string expected){return o is string&&(string)o==expected;}
    static void Equal(object o,string expected){Check(Is(o,expected));}
    static int Number(object o,int lo,int hi){Check(o is int);int i=(int)o;Check(i>=lo&&i<=hi);return i;}
    static void Bool(object o,bool value){Check(o is bool&&(bool)o==value);}
    static void Dns(object v){var s=Text(v,253);Check(Regex.IsMatch(s,@"^(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,63}$")&&!Regex.IsMatch(s,@"(?:^|\.)(?:localhost|local|internal|lan|home|test|invalid|onion|arpa)$",RegexOptions.IgnoreCase));}
    static void Tls(object o){var t=Obj(o);Keys(t,"enabled server_name insecure","utls reality");Bool(t["enabled"],true);Bool(t["insecure"],false);Dns(t["server_name"]);
        if(t.ContainsKey("utls")||t.ContainsKey("reality")){Check(t.ContainsKey("utls")&&t.ContainsKey("reality"));var u=Obj(t["utls"]);Keys(u,"enabled fingerprint");Bool(u["enabled"],true);Equal(u["fingerprint"],"chrome");var r=Obj(t["reality"]);Keys(r,"enabled public_key short_id");Bool(r["enabled"],true);Check(Regex.IsMatch(Text(r["public_key"],43),@"^[a-zA-Z0-9_-]{43}$")&&Regex.IsMatch(Text(r["short_id"],16),@"^(?:[a-f0-9]{2}){1,8}$"));}}
    static void Uuid(object o){Guid g;Check(Guid.TryParseExact(Text(o,36),"D",out g));}
    static void Profile(object o){var p=Obj(o);var kind=Text(p["type"],16);var common="type tag server server_port domain_resolver ";
        if(kind=="vless"){Keys(p,common+"uuid tls","flow");Uuid(p["uuid"]);Tls(p["tls"]);if(p.ContainsKey("flow"))Equal(p["flow"],"xtls-rprx-vision");}
        else if(kind=="vmess"){Keys(p,common+"uuid security alter_id tls");Uuid(p["uuid"]);Check(Is(p["security"],"auto")||Is(p["security"],"aes-128-gcm")||Is(p["security"],"chacha20-poly1305"));Number(p["alter_id"],0,0);Tls(p["tls"]);}
        else if(kind=="trojan"){Keys(p,common+"password tls");Text(p["password"],4096);Tls(p["tls"]);}
        else if(kind=="shadowsocks"){Keys(p,common+"method password");Text(p["password"],4096);Check(Is(p["method"],"aes-128-gcm")||Is(p["method"],"aes-256-gcm")||Is(p["method"],"chacha20-ietf-poly1305"));}
        else throw new InvalidOperationException();Equal(p["tag"],"profile");Dns(p["server"]);Number(p["server_port"],1,65535);Equal(p["domain_resolver"],"local");}
    static string ValidateConfig(string raw){
        // Canonical reserialization prevents alternate duplicate-key semantics from reaching the engine.
        var json=new JavaScriptSerializer{MaxJsonLength=32768,RecursionLimit=12};var d=Obj(json.DeserializeObject(raw));Keys(d,"log inbounds dns outbounds route");
        var log=Obj(d["log"]);Keys(log,"disabled");Bool(log["disabled"],true);
        var inputs=Arr(d["inbounds"]);Check(inputs.Length==1);var inbound=Obj(inputs[0]);Keys(inbound,"type tag listen listen_port users set_system_proxy");Equal(inbound["type"],"mixed");Equal(inbound["tag"],"local-proxy");Equal(inbound["listen"],"127.0.0.1");Number(inbound["listen_port"],1024,65535);Bool(inbound["set_system_proxy"],false);
        var users=Arr(inbound["users"]);Check(users.Length==1);var user=Obj(users[0]);Keys(user,"username password");Check(Regex.IsMatch(Text(user["username"],32),"^[a-f0-9]{32}$")&&Regex.IsMatch(Text(user["password"],64),"^[a-f0-9]{64}$"));
        var dns=Obj(d["dns"]);Keys(dns,"servers final");Equal(dns["final"],"local");var servers=Arr(dns["servers"]);Check(servers.Length==1);var local=Obj(servers[0]);Keys(local,"type tag");Equal(local["type"],"local");Equal(local["tag"],"local");
        var outs=Arr(d["outbounds"]);Check(outs.Length==2);var direct=Obj(outs[0]);Keys(direct,"type tag");Equal(direct["type"],"direct");Equal(direct["tag"],"direct");Profile(outs[1]);
        var route=Obj(d["route"]);Keys(route,"rules final default_domain_resolver");Equal(route["default_domain_resolver"],"local");Check(Is(route["final"],"direct")||Is(route["final"],"profile"));var rules=Arr(route["rules"]);Check(rules.Length<=64);
        foreach(var item in rules){var r=Obj(item);if(Is(r["action"],"reject"))Keys(r,"domain_suffix action");else{Keys(r,"domain_suffix action outbound");Equal(r["action"],"route");Check(Is(r["outbound"],"direct")||Is(r["outbound"],"profile"));}var domains=Arr(r["domain_suffix"]);Check(domains.Length==1);Dns(domains[0]);}
        return json.Serialize(d);
    }
    static string ReadConfig(){
        var task=Task.Factory.StartNew(()=>{
            var bytes=new byte[32769];int offset=0;
            try{var input=Console.OpenStandardInput();while(offset<bytes.Length){int n=input.Read(bytes,offset,bytes.Length-offset);if(n==0)break;offset+=n;}Check(offset>0&&offset<=32768);return ValidateConfig(new UTF8Encoding(false,true).GetString(bytes,0,offset));}
            finally{Array.Clear(bytes,0,bytes.Length);}
        });
        Check(task.Wait(3000));return task.Result; // no engine start on timeout; background read dies with host
    }
    static void WriteConfigBounded(ref IntPtr raw,string config,IntPtr job){
        byte[] data=Encoding.UTF8.GetBytes(config);Check(data.Length<=32768);var handle=new SafeFileHandle(raw,true);raw=IntPtr.Zero;
        var write=Task.Factory.StartNew(()=>{try{using(handle)using(var stream=new FileStream(handle,FileAccess.Write)){stream.Write(data,0,data.Length);stream.Flush();}}finally{Array.Clear(data,0,data.Length);}});
        if(write.Wait(1500))return;
        // Never declare an exit proof after this timeout. Kill only owned Job, then bound writer drain too.
        TerminateJobObject(job,30);try{write.Wait(1500);}catch{}throw new InvalidOperationException("bounded config write failed");
    }
    static bool EmptyJob(IntPtr job){Accounting a;return QueryInformationJobObject(job,1,out a,(uint)Marshal.SizeOf(typeof(Accounting)),IntPtr.Zero)&&a.active==0;}
    static bool DrainJob(IntPtr job){var stop=Stopwatch.StartNew();while(stop.ElapsedMilliseconds<2000){if(EmptyJob(job))return true;Thread.Sleep(30);}return EmptyJob(job);}
    static int Run(string mode,string nonce,Process parent,string directory,EventWaitHandle stop,EventWaitHandle force,string config){
        IntPtr job=IntPtr.Zero,read=IntPtr.Zero,write=IntPtr.Zero,nul=IntPtr.Zero,list=IntPtr.Zero,handles=IntPtr.Zero,environment=IntPtr.Zero;
        bool initialized=false,assigned=false;var child=new ProcessInfo();int result=30;
        try{
            string exe=Path.Combine(directory,"sing-box.exe");
            using(var exeLock=OpenPinned(exe,ExeHash))using(var dllLock=OpenPinned(Path.Combine(directory,"libcronet.dll"),DllHash))using(var licenseLock=OpenPinned(Path.Combine(directory,"LICENSE"),"bb3805862b583aee73ad6f7805ec634747a37257a637a3069857843f05ea589c")){
                FreeConsole();Check(AllocConsole());Check(SetConsoleCtrlHandler(IntPtr.Zero,true));
                var sa=new SecurityAttributes{Length=Marshal.SizeOf(typeof(SecurityAttributes)),Inherit=true};Check(CreatePipe(out read,out write,ref sa,65536));Check(SetHandleInformation(write,HANDLE_FLAG_INHERIT,0));
                nul=CreateFile("NUL",GENERIC_WRITE,3,ref sa,OPEN_EXISTING,0,IntPtr.Zero);Check(ValidHandle(nul));
                job=CreateJobObject(IntPtr.Zero,null);Check(ValidHandle(job));var limits=new ExtendedLimits();limits.basic.flags=JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;Check(SetInformationJobObject(job,9,ref limits,(uint)Marshal.SizeOf(typeof(ExtendedLimits))));
                IntPtr size=IntPtr.Zero;InitializeProcThreadAttributeList(IntPtr.Zero,1,0,ref size);Check(size.ToInt64()>0);list=Marshal.AllocHGlobal(size);Check(InitializeProcThreadAttributeList(list,1,0,ref size));initialized=true;
                handles=Marshal.AllocHGlobal(IntPtr.Size*2);Marshal.WriteIntPtr(handles,0,read);Marshal.WriteIntPtr(handles,IntPtr.Size,nul);Check(UpdateProcThreadAttribute(list,0,new IntPtr(0x00020002),handles,new IntPtr(IntPtr.Size*2),IntPtr.Zero,IntPtr.Zero));
                var start=new StartupInfoEx{attributes=list};start.info.cb=Marshal.SizeOf(typeof(StartupInfoEx));start.info.flags=STARTF_USESTDHANDLES;start.info.stdInput=read;start.info.stdOutput=nul;start.info.stdError=nul;
                string sys=Environment.GetFolderPath(Environment.SpecialFolder.Windows);Check(!String.IsNullOrEmpty(sys));string block="PATH="+Path.Combine(sys,"System32")+"\0SystemRoot="+sys+"\0TEMP="+directory+"\0TMP="+directory+"\0WINDIR="+sys+"\0\0";environment=Marshal.StringToHGlobalUni(block);
                Check(!parent.HasExited);Check(CreateProcess(exe,new StringBuilder("\""+exe+"\" "+mode+" -c stdin"),IntPtr.Zero,IntPtr.Zero,true,CREATE_SUSPENDED|CREATE_NEW_PROCESS_GROUP|EXTENDED_STARTUPINFO_PRESENT|CREATE_UNICODE_ENVIRONMENT,environment,directory,ref start,out child));
                Check(AssignProcessToJobObject(job,child.process));assigned=true;Check(!parent.HasExited);Check(ResumeThread(child.thread)!=UInt32.MaxValue);Close(ref child.thread);Close(ref read);
                WriteConfigBounded(ref write,config,job);
            }
            var elapsed=Stopwatch.StartNew();
            while(!parent.HasExited&&(mode=="run"||elapsed.ElapsedMilliseconds<5000)){
                if(WaitForSingleObject(child.process,0)==WAIT_OBJECT_0){uint code;Check(GetExitCodeProcess(child.process,out code));result=code==0?0:20;break;}
                if(force.WaitOne(0)){Check(TerminateJobObject(job,21));result=21;break;}
                if(stop.WaitOne(50)){if(GenerateConsoleCtrlEvent(CTRL_BREAK_EVENT,child.processId)&&WaitForSingleObject(child.process,1500)==WAIT_OBJECT_0){uint code;Check(GetExitCodeProcess(child.process,out code));result=code==0?0:20;}else{Check(TerminateJobObject(job,21));result=21;}break;}
            }
        }finally{
            if(ValidHandle(child.process)&&WaitForSingleObject(child.process,0)==WAIT_TIMEOUT){if(assigned&&ValidHandle(job))TerminateJobObject(job,21);else TerminateProcess(child.process,30);WaitForSingleObject(child.process,2000);}
            // Even normal child exit is insufficient: all Job members must exit before proof.
            if(assigned&&ValidHandle(job)){if(!DrainJob(job)){TerminateJobObject(job,21);if(!DrainJob(job))result=30;else if(result==0)result=21;}}else result=30;
            Close(ref job);Close(ref child.thread);Close(ref child.process);Close(ref read);Close(ref write);Close(ref nul);
            if(initialized)DeleteProcThreadAttributeList(list);if(list!=IntPtr.Zero)Marshal.FreeHGlobal(list);if(handles!=IntPtr.Zero)Marshal.FreeHGlobal(handles);if(environment!=IntPtr.Zero)Marshal.FreeHGlobal(environment);
        }
        return result;
    }
    static int Main(string[] args){
        // This build cannot run any engine, even if invoked directly with crafted arguments.
        if(!RuntimeEnabled)return 31;
        try{
            // No elevated launch or system routing. Reject administrative token instead of silently using it.
            Check(!new WindowsPrincipal(WindowsIdentity.GetCurrent()).IsInRole(WindowsBuiltInRole.Administrator));
            using(var install=Install()){
            string dir=install.Directory;
            if(args.Length==1&&args[0]=="verify"){
                using(var e=OpenPinned(Path.Combine(dir,"sing-box.exe"),ExeHash))using(var d=OpenPinned(Path.Combine(dir,"libcronet.dll"),DllHash))using(var l=OpenPinned(Path.Combine(dir,"LICENSE"),"bb3805862b583aee73ad6f7805ec634747a37257a637a3069857843f05ea589c"))Console.Write(dir);return 0;
            }
            Check(args.Length==4&&Regex.IsMatch(args[1],"^[a-f0-9]{32}$"));int parentId;Check(Int32.TryParse(args[2],out parentId)&&parentId>0);ulong created;Check(UInt64.TryParse(args[3],out created)&&created>0);string mode=args[0],nonce=args[1];
            uint peer;Check(GetNamedPipeServerProcessId(GetStdHandle(-10),out peer)&&peer==(uint)parentId);
            using(var parent=Process.GetProcessById(parentId)){
                ProveParent(parent,(uint)parentId,created);string prefix="Local\\TimorVpnProxy-"+nonce+"-";
                if(mode=="stop"||mode=="force"){using(var e=EventWaitHandle.OpenExisting(prefix+mode,EventWaitHandleRights.Modify)){Check(e.Set());}return 0;}
                Check(mode=="check"||mode=="run");string config=ReadConfig();ProveParent(parent,(uint)parentId,created);
                // No session directory or writable temp path. Core config is stdin-only; TEMP/TMP point to protected read-only install.
                // If this cannot run without file writes, fail QA; never create/delete by path.
                using(var requestedStop=OwnedEvent(prefix+"stop"))using(var force=OwnedEvent(prefix+"force"))return Run(mode,nonce,parent,dir,requestedStop,force,config); // fixed proof codes require empty Job
            }
            }
        }catch{return 30;} // fixed code, no raw config/state/exception output
    }
}
