// Decode only the chosen movie. Image times and PCM use the same presentation clock.
import AVFoundation
import ImageIO
import Foundation
import UniformTypeIdentifiers

let args = CommandLine.arguments
func fail(_ m:String) -> Never {
    FileHandle.standardError.write(Data((m+"\n").utf8))
    exit(2)
}
guard args.count == 3 else {fail("Expected movie and output directory")}
let url=URL(fileURLWithPath:args[1])
let out=URL(fileURLWithPath:args[2])
let asset=AVURLAsset(url:url)
let seconds=asset.duration.seconds
guard seconds.isFinite, seconds > 0.15, seconds <= 30.05,
      let audio=asset.tracks(withMediaType:.audio).first, !asset.tracks(withMediaType:.video).isEmpty else {
    fail("Choose a video with audio up to 30 seconds.")
}
let decoder=try AVAssetReader(asset:asset)
let pcm=AVAssetReaderTrackOutput(track:audio,outputSettings:[
    AVFormatIDKey:kAudioFormatLinearPCM, AVSampleRateKey:24000, AVNumberOfChannelsKey:1,
    AVLinearPCMIsFloatKey:false, AVLinearPCMBitDepthKey:16, AVLinearPCMIsBigEndianKey:false])
decoder.add(pcm)
guard decoder.startReading() else {fail("Cannot read audio")}
var samples=Data(count:Int(ceil(seconds*24000))*2)
var copied=0
while let sample=pcm.copyNextSampleBuffer() {
    guard let data=CMSampleBufferGetDataBuffer(sample) else {continue}
    let start=Int((CMSampleBufferGetPresentationTimeStamp(sample).seconds*24000).rounded())*2
    let first=max(0,-start),target=max(0,start)
    let length=min(CMBlockBufferGetDataLength(data)-first,samples.count-target)
    if length>0 {
        let status=samples.withUnsafeMutableBytes{ptr in
            CMBlockBufferCopyDataBytes(data,atOffset:first,dataLength:length,destination:ptr.baseAddress!.advanced(by:target))
        }
        if status==kCMBlockBufferNoErr {copied+=length}
    }
}
guard copied>0 else {fail("No audio samples")}
try samples.write(to:out.appendingPathComponent("audio.pcm"))
let image=AVAssetImageGenerator(asset:asset)
image.appliesPreferredTrackTransform=true
image.maximumSize=CGSize(width:1080,height:1080)
image.requestedTimeToleranceBefore=CMTime(seconds:0.04,preferredTimescale:600)
image.requestedTimeToleranceAfter=image.requestedTimeToleranceBefore
let count=min(15,max(3,Int(ceil(seconds*1.5))))
var stamps=[Double]()
for i in 0..<count {
    let at=(Double(i)+0.18)*seconds/Double(count)
    var actual=CMTime.zero
    guard let frame=try? image.copyCGImage(at:CMTime(seconds:at,preferredTimescale:600),actualTime:&actual) else {continue}
    let path=out.appendingPathComponent("frame-\(stamps.count).jpg")
    let enc=CGImageDestinationCreateWithURL(path as CFURL,UTType.jpeg.identifier as CFString,1,nil)!
    CGImageDestinationAddImage(enc,frame,[kCGImageDestinationLossyCompressionQuality:0.86] as CFDictionary)
    guard CGImageDestinationFinalize(enc) else {fail("Frame encoding failed")}
    stamps.append(actual.seconds)
}
guard !stamps.isEmpty else {fail("Video decoding failed")}
let meta=try JSONSerialization.data(withJSONObject:["duration":seconds,"frames":stamps])
FileHandle.standardOutput.write(meta)
