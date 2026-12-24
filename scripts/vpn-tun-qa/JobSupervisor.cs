// Disposable Windows QA only. No app entry, no generic process runner, no arbitrary executable/config.
using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Security.Principal;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using Microsoft.Win32.SafeHandles;

internal static class JobSupervisor
{
    const uint CREATE_SUSPENDED=0x4, CREATE_NEW_PROCESS_GROUP=0x200, EXTENDED_STARTUPINFO_PRESENT=0x80000, CREATE_UNICODE_ENVIRONMENT=0x400;
    const uint STARTF_USESTDHANDLES=0x100, JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE=0x2000;
    const uint WAIT_OBJECT_0=0, WAIT_TIMEOUT=258, HANDLE_FLAG_INHERIT=1;
    const uint GENERIC_WRITE=0x40000000, OPEN_EXISTING=3, CTRL_BREAK_EVENT=1;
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

    static bool ValidHandle(IntPtr h){return h!=IntPtr.Zero&&h!=InvalidHandle;}
    static void Check(bool ok){if(!ok)throw new InvalidOperationException("native QA guard failed");}
    static void Close(ref IntPtr p){if(ValidHandle(p))CloseHandle(p);p=IntPtr.Zero;}
    static string Hash(string file){
        var info=new FileInfo(file);
        Check(info.Exists&&info.Length>0&&info.Length<134217728&&(info.Attributes&FileAttributes.ReparsePoint)==0);
        using(var sha=SHA256.Create())using(var stream=new FileStream(file,FileMode.Open,FileAccess.Read,FileShare.Read))
            return BitConverter.ToString(sha.ComputeHash(stream)).Replace("-","").ToLowerInvariant();
    }
    static string Config(string name,int port){
        // Exactly the same bounded synthetic schema as policy.ts. No external server, no user profile, no default route.
        return "{\"log\":{\"disabled\":true},\"inbounds\":[{\"type\":\"tun\",\"tag\":\"qa-tun\",\"interface_name\":\""+name+"\",\"address\":[\"198.18.0.1/30\"],\"mtu\":1280,\"auto_route\":false,\"strict_route\":false,\"auto_redirect\":false,\"dns_mode\":\"disabled\",\"stack\":\"system\"}],\"outbounds\":[{\"type\":\"direct\",\"tag\":\"qa-loopback\"}],\"route\":{\"rules\":[{\"inbound\":[\"qa-tun\"],\"ip_cidr\":[\"198.18.0.2/32\"],\"port\":["+port+"],\"action\":\"route\",\"outbound\":\"qa-loopback\",\"override_address\":\"127.0.0.1\",\"override_port\":"+port+"},{\"action\":\"reject\"}],\"final\":\"qa-loopback\"}}";
    }
    static int Run(string name,int port,Process parent,Process watchdog,EventWaitHandle requestedStop,string directory)
    {
        IntPtr job=IntPtr.Zero,read=IntPtr.Zero,write=IntPtr.Zero,nul=IntPtr.Zero,list=IntPtr.Zero,handles=IntPtr.Zero,environment=IntPtr.Zero;
        bool initialized=false,assigned=false;var child=new ProcessInfo();
        try{
            string exe=Path.Combine(directory,"sing-box.exe");
            Check(Hash(exe)==ExeHash&&Hash(Path.Combine(directory,"libcronet.dll"))==DllHash);
            // QA helper's private console only. Scoped CTRL_BREAK targets its child group, never runner/other process.
            FreeConsole();Check(AllocConsole());Check(SetConsoleCtrlHandler(IntPtr.Zero,true));
            var sa=new SecurityAttributes{Length=Marshal.SizeOf(typeof(SecurityAttributes)),Inherit=true};
            Check(CreatePipe(out read,out write,ref sa,8192));Check(SetHandleInformation(write,HANDLE_FLAG_INHERIT,0));
            nul=CreateFile("NUL",GENERIC_WRITE,3,ref sa,OPEN_EXISTING,0,IntPtr.Zero);Check(ValidHandle(nul));
            job=CreateJobObject(IntPtr.Zero,null);Check(ValidHandle(job));
            var limits=new ExtendedLimits();limits.basic.flags=JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
            Check(SetInformationJobObject(job,9,ref limits,(uint)Marshal.SizeOf(typeof(ExtendedLimits))));
            IntPtr size=IntPtr.Zero;InitializeProcThreadAttributeList(IntPtr.Zero,1,0,ref size);Check(size.ToInt64()>0);
            list=Marshal.AllocHGlobal(size);Check(InitializeProcThreadAttributeList(list,1,0,ref size));initialized=true;
            handles=Marshal.AllocHGlobal(IntPtr.Size*2);Marshal.WriteIntPtr(handles,0,read);Marshal.WriteIntPtr(handles,IntPtr.Size,nul);
            Check(UpdateProcThreadAttribute(list,0,new IntPtr(0x00020002),handles,new IntPtr(IntPtr.Size*2),IntPtr.Zero,IntPtr.Zero));
            var start=new StartupInfoEx{attributes=list};start.info.cb=Marshal.SizeOf(typeof(StartupInfoEx));start.info.flags=STARTF_USESTDHANDLES;start.info.stdInput=read;start.info.stdOutput=nul;start.info.stdError=nul;
            string systemRoot=Environment.GetEnvironmentVariable("SystemRoot");
            Check(!String.IsNullOrEmpty(systemRoot)&&Path.IsPathRooted(systemRoot));
            // No GH token or arbitrary inherited application environment enters the core process.
            string block="PATH="+directory+";"+Path.Combine(systemRoot,"System32")+"\0SystemRoot="+systemRoot+"\0TEMP="+directory+"\0TMP="+directory+"\0WINDIR="+systemRoot+"\0\0";
            environment=Marshal.StringToHGlobalUni(block);
            Check(CreateProcess(exe,new StringBuilder("\""+exe+"\" run -c stdin"),IntPtr.Zero,IntPtr.Zero,true,CREATE_SUSPENDED|CREATE_NEW_PROCESS_GROUP|EXTENDED_STARTUPINFO_PRESENT|CREATE_UNICODE_ENVIRONMENT,environment,directory,ref start,out child));
            // Child must never run unless Job Object membership is established first.
            Check(AssignProcessToJobObject(job,child.process));assigned=true;
            Check(!parent.HasExited&&!watchdog.HasExited);
            Check(ResumeThread(child.thread)!=UInt32.MaxValue);Close(ref child.thread);Close(ref read);
            byte[] data=Encoding.UTF8.GetBytes(Config(name,port));Check(data.Length<4096);
            using(var pipeHandle=new SafeFileHandle(write,true))using(var stream=new FileStream(pipeHandle,FileAccess.Write)){write=IntPtr.Zero;stream.Write(data,0,data.Length);stream.Flush();}
            File.WriteAllText(Path.Combine(directory,name+".started"),child.processId.ToString(System.Globalization.CultureInfo.InvariantCulture));
            var elapsed=Stopwatch.StartNew();
            while(elapsed.ElapsedMilliseconds<12000&&!parent.HasExited&&!watchdog.HasExited){
                if(WaitForSingleObject(child.process,0)==WAIT_OBJECT_0)return 5; // unexpected child exit
                if(requestedStop.WaitOne(50)){
                    Check(GenerateConsoleCtrlEvent(CTRL_BREAK_EVENT,child.processId));
                    if(WaitForSingleObject(child.process,2000)==WAIT_OBJECT_0){
                        uint code;Check(GetExitCodeProcess(child.process,out code));return code==0?0:6;
                    }
                    // Never call a forced termination graceful success.
                    TerminateJobObject(job,7);Check(WaitForSingleObject(child.process,2000)==WAIT_OBJECT_0);return 7;
                }
            }
            TerminateJobObject(job,8);Check(WaitForSingleObject(child.process,2000)==WAIT_OBJECT_0);return 8;
        }finally{
            // Closing the non-inherited Job Object handle also kills its live child if the helper crashes.
            if(ValidHandle(child.process)&&WaitForSingleObject(child.process,0)==WAIT_TIMEOUT){
                if(assigned&&ValidHandle(job))TerminateJobObject(job,9);else TerminateProcess(child.process,9);
                WaitForSingleObject(child.process,2000);
            }
            Close(ref job);Close(ref child.thread);Close(ref child.process);Close(ref read);Close(ref write);Close(ref nul);
            if(initialized)DeleteProcThreadAttributeList(list);
            if(list!=IntPtr.Zero)Marshal.FreeHGlobal(list);if(handles!=IntPtr.Zero)Marshal.FreeHGlobal(handles);if(environment!=IntPtr.Zero)Marshal.FreeHGlobal(environment);
        }
    }

    static int Main(string[] args)
    {
        // Source-only until root explicitly activates a disposable runner workflow. Never user's host.
        try{
            Check(Environment.OSVersion.Platform==PlatformID.Win32NT&&Environment.Is64BitOperatingSystem);
            string runId=Environment.GetEnvironmentVariable("GITHUB_RUN_ID")??"";
            Check(Environment.GetEnvironmentVariable("GITHUB_ACTIONS")=="true"&&Environment.GetEnvironmentVariable("RUNNER_ENVIRONMENT")=="github-hosted"&&Environment.GetEnvironmentVariable("RUNNER_OS")=="Windows"&&Environment.GetEnvironmentVariable("RUNNER_ARCH")=="X64"&&Environment.GetEnvironmentVariable("GITHUB_REF")=="refs/heads/qa/vpn-tun-proof-dec24"&&Environment.GetEnvironmentVariable("TIMOR_TUN_QA_ACTIVATE")=="owner-reviewed-disposable-only"&&Regex.IsMatch(runId,@"^[1-9][0-9]{0,20}$"));
            Check(new WindowsPrincipal(WindowsIdentity.GetCurrent()).IsInRole(WindowsBuiltInRole.Administrator));
            Check(args.Length==7&&Regex.IsMatch(args[0],"^TimorVpnQa-[a-f0-9]{8}$")&&Regex.IsMatch(args[4],"^[a-f0-9]{32}$"));
            int port,parentId,watchdogId;long parentTicks,watchdogTicks;
            Check(Int32.TryParse(args[1],out port)&&port>1024&&port<=65535);
            Check(Int32.TryParse(args[2],out parentId)&&parentId>0);
            Check(Int64.TryParse(args[3],out parentTicks)&&parentTicks>0);
            Check(Int32.TryParse(args[5],out watchdogId)&&watchdogId>0&&watchdogId!=parentId);
            Check(Int64.TryParse(args[6],out watchdogTicks)&&watchdogTicks>0);
            string directory=Path.Combine(Path.GetTempPath(),"timor-sing-box-1.14.11-windows-x64-qa");
            Check(Directory.Exists(directory)&&(File.GetAttributes(directory)&FileAttributes.ReparsePoint)==0);
            string ownerMarker=Path.Combine(directory,".timor-qa-owner");
            Check(File.Exists(ownerMarker)&&(File.GetAttributes(ownerMarker)&FileAttributes.ReparsePoint)==0&&File.ReadAllText(ownerMarker)==runId);
            using(var parent=Process.GetProcessById(parentId))
            using(var watchdog=Process.GetProcessById(watchdogId))
            using(var me=Process.GetCurrentProcess())
            using(var launch=EventWaitHandle.OpenExisting("Local\\"+args[0]+"-"+args[4]+"-launch"))
            using(var stop=EventWaitHandle.OpenExisting("Local\\"+args[0]+"-"+args[4]+"-stop")){
                Check(parent.ProcessName=="pwsh"&&watchdog.ProcessName=="pwsh");
                Check(parent.StartTime.ToUniversalTime().Ticks==parentTicks&&watchdog.StartTime.ToUniversalTime().Ticks==watchdogTicks&&!parent.HasExited&&!watchdog.HasExited);
                // No core process is created until parent journals this exact helper and the independently ready watchdog arms it.
                Check(launch.WaitOne(8000)&&!parent.HasExited&&!watchdog.HasExited);
                string marker=Path.Combine(directory,args[0]+"."+args[4]+".watchdog-armed");
                var f=new FileInfo(marker);
                Check(f.Exists&&f.Length<1024&&(f.Attributes&FileAttributes.ReparsePoint)==0);
                double age=(DateTime.UtcNow-f.LastWriteTimeUtc).TotalSeconds;
                Check(age>=-1&&age<=5);
                string expected=String.Format(System.Globalization.CultureInfo.InvariantCulture,
                    "ARMED|{0}|{1}|{2}|{3}|{4}|{5}|{6}|{7}|{8}",
                    runId,args[4],args[0],parentId,parentTicks,watchdogId,watchdogTicks,me.Id,me.StartTime.ToUniversalTime().Ticks);
                Check(File.ReadAllText(marker)==expected&&!parent.HasExited&&!watchdog.HasExited);
                return Run(args[0],port,parent,watchdog,stop,directory);
            }
        }catch{return 10;} // fixed code only; no raw exception or config output
    }
}
