import XCTest

#if targetEnvironment(simulator)
final class Tour: XCTestCase {
    private let app = XCUIApplication(bundleIdentifier: "com.companionintelligence.avatar")

    private func button(_ label: String) -> XCUIElement {
        app.buttons.matching(NSPredicate(format: "label CONTAINS[c] %@", label)).firstMatch
    }

    private func checkpoint(_ name: String) {
        let image = XCTAttachment(screenshot: app.screenshot())
        image.name = name
        image.lifetime = .keepAlways
        add(image)
    }

    func testRecordedTourFromCleanInstall() {
        continueAfterFailure = false
        app.launch()
        let welcome = button("Continue")
        XCTAssertTrue(welcome.waitForExistence(timeout: 30))
        checkpoint("welcome")
        welcome.tap()

        // A working first paint alone cannot detect a main thread stuck in iOS speech.
        // Ask for a recorded reply and inspect the transcript after the first interaction.
        let drives = button("Tape drives")
        XCTAssertTrue(drives.waitForExistence(timeout: 30))
        drives.tap()
        let chat = button("Show Chat")
        XCTAssertTrue(chat.waitForExistence(timeout: 15))
        chat.tap()
        let reply = app.staticTexts.matching(
            NSPredicate(format: "label CONTAINS[c] %@", "Those reels hold magnetic tape")
        ).firstMatch
        XCTAssertTrue(reply.waitForExistence(timeout: 20))
        checkpoint("transcript")

        app.terminate()
        app.launch()
        XCTAssertTrue(drives.waitForExistence(timeout: 30))
        XCTAssertFalse(welcome.exists)
        checkpoint("restart")
        app.terminate()
    }
}
#endif
