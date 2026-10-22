// swift-tools-version: 5.9
// iPhone part of the PosPrinter plugin (WiFi printers + AirPrint).
// Capacitor adds this package to the app automatically on `npx cap sync ios`.
import PackageDescription

let package = Package(
    name: "MjtPosPrinter",
    platforms: [.iOS(.v15)],
    products: [
        .library(
            name: "MjtPosPrinter",
            targets: ["PosPrinterPlugin"])
    ],
    dependencies: [
        .package(url: "https://github.com/ionic-team/capacitor-swift-pm.git", from: "8.0.0")
    ],
    targets: [
        .target(
            name: "PosPrinterPlugin",
            dependencies: [
                .product(name: "Capacitor", package: "capacitor-swift-pm"),
                .product(name: "Cordova", package: "capacitor-swift-pm")
            ],
            path: "ios/Sources/PosPrinterPlugin")
    ]
)
