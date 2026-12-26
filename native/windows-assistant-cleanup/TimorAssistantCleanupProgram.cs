// Dedicated build-time compiled front door, no shell, path arguments, elevation,
// or arbitrary operation. Delegate unchanged captured-identity verification.
using System;
using System.IO;
using System.Text;
public static class TimorAssistantCleanupProgram {
  static readonly byte[] Magic=Encoding.ASCII.GetBytes("TAFC0001");
  static readonly UTF8Encoding StrictUtf8=new UTF8Encoding(false,true);
  static string Field(BinaryReader reader,int maximumBytes,int maximumChars){
    int length=reader.ReadInt32();
    if(length<1||length>maximumBytes)throw new InvalidDataException();
    byte[] bytes=reader.ReadBytes(length);
    if(bytes.Length!=length)throw new EndOfStreamException();
    string value=StrictUtf8.GetString(bytes);
    if(value.Length<1||value.Length>maximumChars||value.IndexOf('\0')>=0)throw new InvalidDataException();
    return value;
  }
  public static int Main(string[] args){
    bool result=false;
    try{
      if(args.Length==0){
        using(BinaryReader reader=new BinaryReader(Console.OpenStandardInput(),StrictUtf8)){
          byte[] magic=reader.ReadBytes(Magic.Length);
          if(magic.Length!=Magic.Length)throw new InvalidDataException();
          for(int i=0;i<Magic.Length;i++)if(magic[i]!=Magic[i])throw new InvalidDataException();
          string[] fields=new string[10];
          fields[0]=Field(reader,16384,4096);fields[1]=Field(reader,16384,4096);
          for(int i=2;i<10;i++)fields[i]=Field(reader,20,20);
          if(reader.BaseStream.ReadByte()!=-1)throw new InvalidDataException();
          result=TimorOwnedAssistantFile.RemoveCaptured(fields[0],fields[1],fields[2],fields[3],fields[4],fields[5],fields[6],fields[7],fields[8],fields[9]);
        }
      }
    }catch{result=false;}
    Console.WriteLine(result?"true":"false");
    return 0;
  }
}
