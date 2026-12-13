import AppKit
let dir=URL(fileURLWithPath:CommandLine.arguments[1])
guard let mark=NSImage(contentsOfFile:"studio/mark.svg") else{fatalError("Missing DexGuitar mark")}
for size in [16,32,128,256,512] {
    for scale in 1...2{
        let n=size*scale
        let rep=NSBitmapImageRep(bitmapDataPlanes:nil,pixelsWide:n,pixelsHigh:n,bitsPerSample:8,samplesPerPixel:4,hasAlpha:true,isPlanar:false,colorSpaceName:.deviceRGB,bytesPerRow:0,bitsPerPixel:0)!
        NSGraphicsContext.saveGraphicsState()
        NSGraphicsContext.current=NSGraphicsContext(bitmapImageRep:rep)
        let ctx=NSGraphicsContext.current!.cgContext
        ctx.scaleBy(x:CGFloat(n)/1024,y:CGFloat(n)/1024)
        NSColor(srgbRed:0.07,green:0.09,blue:0.08,alpha:1).setFill()
        NSBezierPath(roundedRect:NSRect(x:65,y:65,width:894,height:894),xRadius:196,yRadius:196).fill()
        NSGraphicsContext.current?.imageInterpolation = .high
        mark.draw(in:NSRect(x:124,y:124,width:776,height:776))
        NSGraphicsContext.restoreGraphicsState()
        let path="icon_\(size)x\(size)"+(scale==2 ? "@2x":"")+".png"
        try rep.representation(using:.png,properties:[:])!.write(to:dir.appendingPathComponent(path))
    }
}
