// Dormant N-API bootstrap: fixed installed helper, no arbitrary path/command, no networking.
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <shlobj.h>
#include <aclapi.h>
#include <sddl.h>
#include <wintrust.h>
#include <softpub.h>
#include <node_api.h>
#include <string>
#include <vector>
#include <memory>
#include <cwchar>
#include <stdexcept>
#pragma comment(lib,"shell32.lib")
#pragma comment(lib,"ole32.lib")
#pragma comment(lib,"advapi32.lib")
#pragma comment(lib,"wintrust.lib")

static constexpr bool kNativeBootstrapApproved=false; // no runtime/environment override
struct H { HANDLE v=INVALID_HANDLE_VALUE; ~H(){if(v!=INVALID_HANDLE_VALUE)CloseHandle(v);} H()=default; H(const H&)=delete;H& operator=(const H&)=delete; };
struct Local { HLOCAL v=nullptr; ~Local(){if(v)LocalFree(v);} };
static void require(bool ok){if(!ok)throw std::runtime_error("native host unavailable");}
static bool equalPath(const std::wstring& a,const std::wstring& b){return CompareStringOrdinal(a.data(),static_cast<int>(a.size()),b.data(),static_cast<int>(b.size()),TRUE)==CSTR_EQUAL;}
static bool trustedSid(PSID sid){
    if(!sid||!IsValidSid(sid))return false;
    LPWSTR text=nullptr;if(!ConvertSidToStringSidW(sid,&text))return false;Local allocated;allocated.v=text;
    return wcscmp(text,L"S-1-5-18")==0||wcscmp(text,L"S-1-5-32-544")==0||wcscmp(text,L"S-1-5-80-956008885-3418522649-1831038044-1853292631-2271478464")==0;
}
static std::wstring folder(REFKNOWNFOLDERID id){PWSTR out=nullptr;require(SUCCEEDED(SHGetKnownFolderPath(id,KF_FLAG_DEFAULT,nullptr,&out))&&out);std::wstring p(out);CoTaskMemFree(out);require(p.size()>3&&p[1]==L':'&&p[2]==L'\\');return p;}
struct InstallLease {
    std::vector<HANDLE> handles;bool released=false;
    void release(){if(released)return;released=true;for(auto it=handles.rbegin();it!=handles.rend();++it)CloseHandle(*it);handles.clear();}
    ~InstallLease(){release();}
};
static void attestObject(const std::wstring& p,bool dir,InstallLease& lease){
    H h;h.v=CreateFileW(p.c_str(),READ_CONTROL|FILE_READ_ATTRIBUTES,(dir?FILE_SHARE_READ|FILE_SHARE_WRITE:FILE_SHARE_READ),nullptr,OPEN_EXISTING,FILE_FLAG_OPEN_REPARSE_POINT|(dir?FILE_FLAG_BACKUP_SEMANTICS:0),nullptr);require(h.v!=INVALID_HANDLE_VALUE);
    BY_HANDLE_FILE_INFORMATION info{};require(GetFileInformationByHandle(h.v,&info)&&!(info.dwFileAttributes&FILE_ATTRIBUTE_REPARSE_POINT)&&bool(info.dwFileAttributes&FILE_ATTRIBUTE_DIRECTORY)==dir);
    std::vector<wchar_t> finalPath(32768);DWORD count=GetFinalPathNameByHandleW(h.v,finalPath.data(),static_cast<DWORD>(finalPath.size()),FILE_NAME_NORMALIZED|VOLUME_NAME_DOS);
    require(count>0&&count<finalPath.size()&&equalPath(std::wstring(finalPath.data(),count),L"\\\\?\\"+p));
    PSID owner=nullptr;PACL dacl=nullptr;PSECURITY_DESCRIPTOR descriptor=nullptr;
    require(GetSecurityInfo(h.v,SE_FILE_OBJECT,OWNER_SECURITY_INFORMATION|DACL_SECURITY_INFORMATION,&owner,nullptr,&dacl,nullptr,&descriptor)==ERROR_SUCCESS);
    Local security;security.v=descriptor;require(trustedSid(owner)&&dacl&&IsValidAcl(dacl));
    ACL_SIZE_INFORMATION size{};require(GetAclInformation(dacl,&size,sizeof(size),AclSizeInformation));
    constexpr DWORD mutate=FILE_WRITE_DATA|FILE_APPEND_DATA|FILE_WRITE_EA|FILE_WRITE_ATTRIBUTES|FILE_DELETE_CHILD|DELETE|WRITE_DAC|WRITE_OWNER|GENERIC_WRITE|GENERIC_ALL;
    for(DWORD i=0;i<size.AceCount;i++){
        void* raw=nullptr;require(GetAce(dacl,i,&raw)&&raw);auto head=static_cast<ACE_HEADER*>(raw);if(head->AceFlags&INHERIT_ONLY_ACE)continue;
        if(head->AceType==ACCESS_DENIED_ACE_TYPE)continue;
        // Fail closed on complex/object/callback/conditional ACLs instead of guessing.
        require(head->AceType==ACCESS_ALLOWED_ACE_TYPE);auto ace=static_cast<ACCESS_ALLOWED_ACE*>(raw);
        if(ace->Mask&mutate)require(trustedSid(reinterpret_cast<PSID>(&ace->SidStart)));
    }
    lease.handles.push_back(h.v);h.v=INVALID_HANDLE_VALUE; // keep canonical identity handle through JS hash/spawn, no share DELETE or file WRITE
}
static void attestAncestors(const std::wstring& p,InstallLease& lease){
    require(p.size()>=3&&p[1]==L':'&&p[2]==L'\\');std::wstring at=p.substr(0,3);attestObject(at,true,lease);
    size_t i=3;while(i<p.size()){size_t end=p.find(L'\\',i);if(end==std::wstring::npos)end=p.size();require(end>i);if(at.back()!=L'\\')at+=L'\\';at+=p.substr(i,end-i);attestObject(at,true,lease);i=end+1;}
}
static void attestSignature(const std::wstring& file){
    WINTRUST_FILE_INFO target{};target.cbStruct=sizeof(target);target.pcwszFilePath=file.c_str();
    WINTRUST_DATA data{};data.cbStruct=sizeof(data);data.dwUIChoice=WTD_UI_NONE;data.fdwRevocationChecks=WTD_REVOKE_NONE;data.dwUnionChoice=WTD_CHOICE_FILE;data.pFile=&target;data.dwStateAction=WTD_STATEACTION_VERIFY;data.dwProvFlags=WTD_CACHE_ONLY_URL_RETRIEVAL;
    GUID policy=WINTRUST_ACTION_GENERIC_VERIFY_V2;LONG verified=WinVerifyTrust(nullptr,&policy,&data);data.dwStateAction=WTD_STATEACTION_CLOSE;WinVerifyTrust(nullptr,&policy,&data);
    // Signature chain cached validation only, not revocation status or pinned signer; exact artifact SHA is separately mandatory in TS.
    require(verified==ERROR_SUCCESS);
}
static void finalizeLease(napi_env,void* data,void*){delete static_cast<InstallLease*>(data);}
static napi_value releaseLease(napi_env env,napi_callback_info info){
    size_t argc=1;napi_value argv[1],self=nullptr;void* pointer=nullptr;
    if(napi_get_cb_info(env,info,&argc,argv,&self,nullptr)!=napi_ok||argc!=0||napi_unwrap(env,self,&pointer)!=napi_ok||!pointer){napi_throw_error(env,nullptr,"Native VPN lease unavailable");return nullptr;}
    auto lease=static_cast<InstallLease*>(pointer);lease->release();napi_value ok;if(napi_get_boolean(env,true,&ok)!=napi_ok)return nullptr;return ok;
}
static napi_value resolveAndAttestProtectedHost(napi_env env,napi_callback_info info){
    size_t argc=1;napi_value argv[1];if(napi_get_cb_info(env,info,&argc,argv,nullptr,nullptr)!=napi_ok||argc!=0||!kNativeBootstrapApproved){napi_throw_error(env,nullptr,"Native VPN bootstrap unavailable");return nullptr;}
    try{
        std::wstring pf=folder(FOLDERID_ProgramFilesX64),win=folder(FOLDERID_Windows),root=pf+L"\\TimorVpnCore",version=root+L"\\1.14.11",host=version+L"\\TimorVpnHost.exe";
        auto lease=std::make_unique<InstallLease>();attestAncestors(version,*lease);attestObject(host,false,*lease);attestObject(version+L"\\sing-box.exe",false,*lease);attestObject(version+L"\\libcronet.dll",false,*lease);attestObject(version+L"\\LICENSE",false,*lease);attestAncestors(win+L"\\System32",*lease);attestSignature(host);
        FILETIME created{},exited{},kernel{},user{};require(GetProcessTimes(GetCurrentProcess(),&created,&exited,&kernel,&user));
        ULARGE_INTEGER tick{};tick.LowPart=created.dwLowDateTime;tick.HighPart=created.dwHighDateTime;require(tick.QuadPart>0);std::string creation=std::to_string(tick.QuadPart);
        napi_value result,hostValue,windowsValue,parentValue,release;require(napi_create_object(env,&result)==napi_ok);
        require(napi_create_string_utf16(env,reinterpret_cast<const char16_t*>(host.data()),host.size(),&hostValue)==napi_ok);
        require(napi_create_string_utf16(env,reinterpret_cast<const char16_t*>(win.data()),win.size(),&windowsValue)==napi_ok);
        require(napi_create_string_utf8(env,creation.data(),creation.size(),&parentValue)==napi_ok);
        require(napi_create_function(env,"release",NAPI_AUTO_LENGTH,releaseLease,nullptr,&release)==napi_ok);
        require(napi_set_named_property(env,result,"host",hostValue)==napi_ok&&napi_set_named_property(env,result,"windows",windowsValue)==napi_ok&&napi_set_named_property(env,result,"parentCreation",parentValue)==napi_ok&&napi_set_named_property(env,result,"release",release)==napi_ok);
        require(napi_wrap(env,result,lease.get(),finalizeLease,nullptr,nullptr)==napi_ok);lease.release();return result;
    }catch(...){napi_throw_error(env,nullptr,"Native VPN bootstrap unavailable");return nullptr;}
}
static napi_value init(napi_env env,napi_value exports){napi_value fn;if(napi_create_function(env,"resolveAndAttestProtectedHost",NAPI_AUTO_LENGTH,resolveAndAttestProtectedHost,nullptr,&fn)!=napi_ok)return nullptr;if(napi_set_named_property(env,exports,"resolveAndAttestProtectedHost",fn)!=napi_ok)return nullptr;return exports;}
NAPI_MODULE(NODE_GYP_MODULE_NAME,init)
